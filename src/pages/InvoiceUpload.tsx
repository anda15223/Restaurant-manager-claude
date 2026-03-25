import { useState, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import * as pdfjsLib from "pdfjs-dist";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, Upload, Loader2, FileText, Image as ImageIcon, ShoppingCart, Receipt } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSuppliers } from "@/hooks/usePurchases";
import { extractPdfTextLayer } from "@/lib/pdfTextExtractor";
import { parseInvoiceFromTextLayer } from "@/lib/invoiceTableParser";

type DocumentSource = "invoice" | "weborder";

export default function InvoiceUpload() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const scopedLocation = searchParams.get("location") || undefined;
  const [loading, setLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [documentSource, setDocumentSource] = useState<DocumentSource>("invoice");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { data: suppliers = [] } = useSuppliers();

  const resizeImage = (f: File, maxW = 1600, maxH = 1600, quality = 0.8): Promise<{ base64: string; mimeType: string }> => {
    return new Promise((resolve, reject) => {
      const img = new window.Image();
      const url = URL.createObjectURL(f);
      img.onload = () => {
        URL.revokeObjectURL(url);
        let { width, height } = img;
        if (width > maxW || height > maxH) {
          const r = Math.min(maxW / width, maxH / height);
          width = Math.round(width * r);
          height = Math.round(height * r);
        }
        const c = document.createElement("canvas");
        c.width = width;
        c.height = height;
        c.getContext("2d")!.drawImage(img, 0, 0, width, height);
        resolve({ base64: c.toDataURL("image/jpeg", quality).split(",")[1], mimeType: "image/jpeg" });
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Image load failed")); };
      img.src = url;
    });
  };

  const pdfToPages = async (f: File): Promise<{ base64: string; mimeType: string }[]> => {
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs`;
    const buf = await f.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    const pages: { base64: string; mimeType: string }[] = [];
    const maxDim = 2048;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const vp = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = vp.width;
      canvas.height = vp.height;
      await page.render({ canvasContext: canvas.getContext("2d")!, viewport: vp }).promise;
      let src = canvas;
      if (canvas.width > maxDim || canvas.height > maxDim) {
        const r = Math.min(maxDim / canvas.width, maxDim / canvas.height);
        const resized = document.createElement("canvas");
        resized.width = Math.round(canvas.width * r);
        resized.height = Math.round(canvas.height * r);
        resized.getContext("2d")!.drawImage(canvas, 0, 0, resized.width, resized.height);
        src = resized;
      }
      pages.push({ base64: src.toDataURL("image/jpeg", 0.85).split(",")[1], mimeType: "image/jpeg" });
    }
    return pages;
  };

  const handleFileUpload = async (f: File) => {
    setFileName(f.name);
    setLoading(true);

    try {
      const supplierList = suppliers.map((s) => ({ id: s.id, name: s.name, cvr: s.cvr }));
      let ext: any;
      let meta: any;
      let validation: any = null;
      let usedTableParser = false;

      if (f.type === "application/pdf") {
        // ─── PRIMARY: Text layer extraction + coordinate-based table parsing ───
        setLoadingStep("Extracting text positions from PDF...");
        const textPages = await extractPdfTextLayer(f);
        const totalTokens = textPages.reduce((s, p) => s + p.tokens.length, 0);
        console.log("[InvoiceUpload] Text layer extracted:", totalTokens, "tokens across", textPages.length, "pages");

        if (totalTokens > 20) {
          // We have enough text tokens — use coordinate-based parsing
          setLoadingStep("Parsing table structure...");
          const parsed = parseInvoiceFromTextLayer(textPages, supplierList);
          console.log("[InvoiceUpload] Table parser result:", parsed.line_items.length, "lines, template:", parsed.template);

          if (parsed.line_items.length >= 3) {
            // Good result from table parser — use it
            usedTableParser = true;
            ext = {
              supplier_name: parsed.supplier_name,
              supplier_cvr: parsed.supplier_cvr,
              invoice_number: parsed.invoice_number,
              invoice_date: parsed.invoice_date,
              currency: parsed.currency,
              subtotal: parsed.subtotal,
              vat_amount: parsed.vat_amount,
              total_amount: parsed.total_amount,
              line_items: parsed.line_items.map((li) => ({
                product_code: li.product_code,
                description: li.description,
                producer: li.producer,
                quantity: li.quantity,
                unit: li.unit,
                raw_unit: li.raw_unit,
                normalized_unit: li.normalized_unit,
                unit_price: li.unit_price,
                discount: li.discount,
                total_price: li.total_price,
              })),
              confidence: {
                supplier_name: parsed.supplier_name ? 0.9 : 0.3,
                invoice_date: parsed.invoice_date ? 0.9 : 0.3,
                total_amount: parsed.total_amount ? 0.95 : 0.3,
                // line_items confidence will be computed dynamically during review
                line_items: null,
              },
              category: "Other",
            };
            meta = {
              model: "table-parser",
              extraction_version: "v8-coordinate",
              pages_processed: textPages.length,
              template: parsed.template,
              total_tokens: totalTokens,
            };

            // Run server-side validation
            setLoadingStep("Validating extraction...");
            const { data: valData, error: valErr } = await supabase.functions.invoke("scan-invoice", {
              body: { validate_only: true, extracted: ext },
            });
            if (!valErr && valData?.validation) {
              validation = valData.validation;
            }
          }
        }

        if (!usedTableParser) {
          // ─── FALLBACK: AI-based image extraction ───
          console.log("[InvoiceUpload] Text layer insufficient, falling back to AI image extraction");
          setLoadingStep("Rendering PDF pages for AI extraction...");
          const pages = await pdfToPages(f);
          setLoadingStep("Extracting invoice data with AI — this may take 15–30 seconds...");
          const { data, error } = await supabase.functions.invoke("scan-invoice", {
            body: { pages, suppliers: supplierList },
          });
          if (error) throw error;
          if (!data?.success) throw new Error(data?.error || "Extraction failed");
          ext = data.data;
          meta = data.meta;
          validation = data.validation || null;
        }
      } else {
        // ─── Image files: always use AI ───
        setLoadingStep("Processing image with AI — this may take 15–30 seconds...");
        const result = await resizeImage(f);
        const { data, error } = await supabase.functions.invoke("scan-invoice", {
          body: { imageBase64: result.base64, mimeType: result.mimeType, suppliers: supplierList },
        });
        if (error) throw error;
        if (!data?.success) throw new Error(data?.error || "Extraction failed");
        ext = data.data;
        meta = data.meta;
        validation = data.validation || null;
      }

      // Match supplier — sort by name length descending so longer/more-specific names match first
      // (e.g. "Italian Wine Trading" matches before "Triple Trading")
      const sortedSuppliers = [...suppliers].sort((a, b) => b.name.length - a.name.length);
      const extractedName = (ext.supplier_name || "").toLowerCase().trim();
      let matched: typeof suppliers[number] | undefined;
      if (extractedName.length > 0) {
        // Priority 1: CVR match
        matched = sortedSuppliers.find(
          (s) => s.cvr && ext.supplier_cvr && s.cvr === ext.supplier_cvr
        );
        // Priority 2: Extracted name contains known supplier name
        if (!matched) {
          matched = sortedSuppliers.find(
            (s) => extractedName.includes(s.name.toLowerCase())
          );
        }
        // Priority 3: Known supplier name contains extracted name (only if extracted name is specific enough)
        if (!matched && extractedName.length >= 4) {
          matched = sortedSuppliers.find(
            (s) => s.name.toLowerCase().includes(extractedName)
          );
        }
      }

      // Store in sessionStorage for review page
      const reviewData: any = {
        extraction: ext,
        meta,
        validation,
        matchedSupplierId: matched?.id || null,
        pendingSupplier: !matched && ext.supplier_name ? { name: ext.supplier_name, cvr: ext.supplier_cvr || null } : null,
        fileName: f.name,
        documentSource,
      };

      // Create preview data URL
      const reader = new FileReader();
      reader.onload = () => {
        reviewData.previewDataUrl = reader.result as string;
        reviewData.fileBase64 = (reader.result as string).split(",")[1];
        reviewData.fileMimeType = f.type;
        sessionStorage.setItem("invoiceReviewData", JSON.stringify(reviewData));
        navigate("/purchases/review" + (scopedLocation ? `?location=${encodeURIComponent(scopedLocation)}` : ""));
      };
      reader.readAsDataURL(f);
    } catch (err: any) {
      console.error("Scan error:", err);
      toast.error(`Failed to read invoice: ${err.message}`);
      setLoading(false);
      setFileName(null);
      setLoadingStep("");
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="fixed inset-0 bg-gradient-to-br from-primary/5 via-background to-background pointer-events-none" />
      <div className="relative max-w-2xl mx-auto p-4 sm:p-6 space-y-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/purchases" + (scopedLocation ? `?location=${encodeURIComponent(scopedLocation)}` : ""))}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
         <div>
            <h1 className="text-xl font-bold tracking-tight">Upload Document</h1>
            <p className="text-xs text-muted-foreground">Upload an invoice or web order to extract data</p>
          </div>
        </div>

        {/* Document Type Selector */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Document Type</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3">
              <button
                className={`flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-colors ${
                  documentSource === "invoice"
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-muted-foreground/30"
                }`}
                onClick={() => setDocumentSource("invoice")}
              >
                <Receipt className={`h-6 w-6 ${documentSource === "invoice" ? "text-primary" : "text-muted-foreground"}`} />
                <div className="text-center">
                  <p className="text-sm font-medium">Invoice (Faktura)</p>
                  <p className="text-xs text-muted-foreground">Contains prices & totals</p>
                </div>
              </button>
              <button
                className={`flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-colors ${
                  documentSource === "weborder"
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-muted-foreground/30"
                }`}
                onClick={() => setDocumentSource("weborder")}
              >
                <ShoppingCart className={`h-6 w-6 ${documentSource === "weborder" ? "text-primary" : "text-muted-foreground"}`} />
                <div className="text-center">
                  <p className="text-sm font-medium">Web Order (Bestilling)</p>
                  <p className="text-xs text-muted-foreground">Contains exact quantities</p>
                </div>
              </button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Select {documentSource === "weborder" ? "Web Order" : "Invoice"} File</CardTitle>
          </CardHeader>
          <CardContent>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp,.pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFileUpload(f);
              }}
            />

            {loading ? (
              <div className="flex flex-col items-center justify-center py-12 gap-4">
                <Loader2 className="h-10 w-10 animate-spin text-primary" />
                <div className="text-center">
                  <p className="text-sm font-medium">Processing {fileName}...</p>
                  <p className="text-xs text-muted-foreground mt-1">{loadingStep || "Starting..."}</p>
                  <p className="text-xs text-muted-foreground mt-2">Please don't close this page</p>
                </div>
              </div>
            ) : (
              <div
                className="border-2 border-dashed rounded-lg p-12 text-center cursor-pointer hover:border-primary/50 hover:bg-muted/30 transition-colors"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-10 w-10 text-muted-foreground mx-auto mb-4" />
                <p className="text-sm font-medium">Click to upload or drag & drop</p>
                <p className="text-xs text-muted-foreground mt-1">Supports PDF, JPG, PNG, WebP</p>
                <div className="flex items-center justify-center gap-4 mt-4">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <FileText className="h-3.5 w-3.5" /> PDF (table parser)
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <ImageIcon className="h-3.5 w-3.5" /> Images (AI)
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
