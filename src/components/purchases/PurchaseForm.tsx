import { useState } from "react";
import { useNavigate } from "react-router-dom";
import * as pdfjsLib from "pdfjs-dist";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Plus, Upload, ScanLine, Loader2, Package, UserPlus, CheckCircle, AlertTriangle, Trash2, Copy } from "lucide-react";
import { toast } from "sonner";
import { useCreatePurchase, useSuppliers, useCreateSupplier, PURCHASE_CATEGORIES, type PurchaseInsert } from "@/hooks/usePurchases";
import { useLocations } from "@/hooks/useLocations";
import { useCostCenters } from "@/hooks/useCostCenters";

import { supabase } from "@/integrations/supabase/client";

interface LineItem {
  description: string;
  product_code?: string | null;
  quantity?: number | null;
  unit?: string | null;
  unit_price?: number | null;
  total_price?: number | null;
  cost_center_id?: string | null;
  is_vat?: boolean;
}

interface Confidence {
  supplier_name?: number;
  invoice_date?: number;
  total_amount?: number;
  line_items?: number;
}

interface ExtractionResult {
  supplier_name?: string;
  supplier_cvr?: string;
  invoice_number?: string;
  invoice_date?: string;
  currency?: string;
  subtotal?: number;
  vat_amount?: number;
  total_amount?: number;
  category?: string;
  notes?: string;
  line_items?: LineItem[];
  confidence?: Confidence;
}

interface ExtractionMeta {
  model: string;
  extraction_version: string;
}

type Step = "upload" | "review" | "form";

export function PurchaseForm({ scopedLocation }: { scopedLocation?: string }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [step, setStep] = useState<Step>("upload");
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [defaultCostCenterId, setDefaultCostCenterId] = useState<string>("");
  const [form, setForm] = useState<Partial<PurchaseInsert>>({
    invoice_date: new Date().toISOString().split("T")[0],
    status: "received",
    ...(scopedLocation ? { location: scopedLocation } : {}),
  });
  const [file, setFile] = useState<File | null>(null);

  // Extraction state
  const [rawExtraction, setRawExtraction] = useState<ExtractionResult | null>(null);
  const [extractionMeta, setExtractionMeta] = useState<ExtractionMeta | null>(null);
  const [confidence, setConfidence] = useState<Confidence>({});

  // New supplier confirmation state
  const [pendingSupplier, setPendingSupplier] = useState<{ name: string; cvr: string | null } | null>(null);
  const [showSupplierConfirm, setShowSupplierConfirm] = useState(false);

  const { data: suppliers = [] } = useSuppliers();
  const { data: locations = [] } = useLocations();
  const { data: costCenters = [] } = useCostCenters();
  const createPurchase = useCreatePurchase();
  const createSupplier = useCreateSupplier();

  const resetForm = () => {
    setForm({
      invoice_date: new Date().toISOString().split("T")[0],
      status: "received",
      ...(scopedLocation ? { location: scopedLocation } : {}),
    });
    setFile(null);
    setLineItems([]);
    setRawExtraction(null);
    setExtractionMeta(null);
    setConfidence({});
    setDefaultCostCenterId("");
    setStep("upload");
  };

  // --- Image processing ---
  const resizeAndCompressImage = (file: File, maxWidth = 1600, maxHeight = 1600, quality = 0.8): Promise<{ base64: string; mimeType: string }> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        let { width, height } = img;
        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve({ base64: dataUrl.split(",")[1], mimeType: "image/jpeg" });
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Failed to load image")); };
      img.src = url;
    });
  };

  const pdfToPages = async (file: File): Promise<{ base64: string; mimeType: string }[]> => {
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs`;
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const pages: { base64: string; mimeType: string }[] = [];
    const maxDim = 2048;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const scale = 3;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext("2d")!;
      await page.render({ canvasContext: ctx, viewport }).promise;
      let src = canvas;
      if (canvas.width > maxDim || canvas.height > maxDim) {
        const ratio = Math.min(maxDim / canvas.width, maxDim / canvas.height);
        const resized = document.createElement("canvas");
        resized.width = Math.round(canvas.width * ratio);
        resized.height = Math.round(canvas.height * ratio);
        resized.getContext("2d")!.drawImage(canvas, 0, 0, resized.width, resized.height);
        src = resized;
      }
      pages.push({ base64: src.toDataURL("image/jpeg", 0.85).split(",")[1], mimeType: "image/jpeg" });
    }
    return pages;
  };

  // --- Scan: redirect to full-page upload/review flow ---
  const handleScanRedirect = () => {
    setOpen(false);
    resetForm();
    navigate("/purchases/upload" + (scopedLocation ? `?location=${encodeURIComponent(scopedLocation)}` : ""));
  };

  // --- Supplier creation ---
  const handleConfirmCreateSupplier = async () => {
    if (!pendingSupplier) return;
    try {
      const newSupplier = await createSupplier.mutateAsync({
        name: pendingSupplier.name,
        cvr: pendingSupplier.cvr,
      });
      setForm((prev) => ({ ...prev, supplier_id: newSupplier.id }));
      setPendingSupplier(null);
      setShowSupplierConfirm(false);
      toast.success(`Supplier created: ${pendingSupplier.name}`);
    } catch {
      toast.error(`Failed to create supplier`);
    }
  };

  // --- Line item editing ---
  const updateLineItem = (index: number, field: keyof LineItem, value: string | number | null) => {
    setLineItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item))
    );
  };

  const removeLineItem = (index: number) => {
    setLineItems((prev) => prev.filter((_, i) => i !== index));
  };

  const addLineItem = () => {
    setLineItems((prev) => [...prev, { description: "", quantity: null, unit: null, unit_price: null, total_price: null, cost_center_id: defaultCostCenterId || null }]);
  };

  const duplicateLineItem = (index: number) => {
    setLineItems((prev) => {
      const item = prev[index];
      const halfTotal = item.total_price ? Math.round((item.total_price / 2) * 100) / 100 : null;
      const original = { ...item, total_price: halfTotal };
      const copy = { ...item, total_price: item.total_price ? Math.round((item.total_price - (halfTotal || 0)) * 100) / 100 : null, cost_center_id: null };
      return [...prev.slice(0, index), original, copy, ...prev.slice(index + 1)];
    });
  };

  // Apply default cost center to all lines without one
  const applyDefaultCostCenter = (ccId: string) => {
    setDefaultCostCenterId(ccId);
    setLineItems((prev) =>
      prev.map((item) => ({
        ...item,
        cost_center_id: item.cost_center_id || ccId,
      }))
    );
  };

  // --- Validation ---
  const lineTotalSum = lineItems.reduce((sum, li) => sum + (li.total_price || 0), 0);
  const invoiceTotal = form.total_amount || 0;
  const totalDiff = Math.abs(lineTotalSum - invoiceTotal);
  const totalBalanced = lineItems.length === 0 || totalDiff <= 0.05;

  // --- Submit ---
  const handleSubmit = async () => {
    if (!form.supplier_id || !form.location || !form.invoice_date || !form.total_amount || !form.category) {
      toast.error("Please fill in all required fields (supplier, venue, date, amount, category)");
      return;
    }

    if (!totalBalanced && lineItems.length > 0) {
      toast.error("Line items total doesn't match invoice total", {
        description: `Lines: ${lineTotalSum.toFixed(2)} DKK vs Invoice: ${invoiceTotal.toFixed(2)} DKK (diff: ${totalDiff.toFixed(2)})`,
      });
      return;
    }

    let attachment_url: string | undefined;

    if (file) {
      setUploading(true);
      const ext = file.name.split(".").pop();
      const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error } = await supabase.storage.from("invoice-attachments").upload(path, file);
      setUploading(false);
      if (error) {
        toast.error("Failed to upload attachment");
        return;
      }
      attachment_url = path;
    }

    const purchasePayload: any = {
      ...(form as PurchaseInsert),
      attachment_url,
    };

    // Store raw extraction data
    if (rawExtraction) {
      purchasePayload.extraction_json = rawExtraction;
      purchasePayload.extraction_model = extractionMeta?.model || null;
      purchasePayload.extraction_version = extractionMeta?.extraction_version || null;
    }

    createPurchase.mutate(purchasePayload, {
      onSuccess: async (newPurchase) => {
        if (lineItems.length > 0 && newPurchase?.id) {
          const { error: lineError } = await supabase
            .from("purchase_line_items")
            .insert(
              lineItems
                .filter((item) => item.description.trim())
                .map((item) => ({
                  purchase_id: newPurchase.id,
                  description: item.description,
                  quantity: item.quantity,
                  unit: item.unit,
                  unit_price: item.unit_price,
                  total_price: item.total_price,
                  cost_center_id: item.cost_center_id || null,
                  is_vat: item.is_vat || false,
                  supplier_product_code: item.product_code || null,
                  raw_product_name: item.description,
                }))
            );
          if (lineError) {
            console.error("Failed to save line items:", lineError);
            toast.error("Purchase saved but line items failed");
          }
        }
        toast.success("Purchase saved");
        resetForm();
        setOpen(false);
      },
      onError: (err) => {
        if (err.message?.includes("idx_purchases_dedup")) {
          toast.error("Duplicate invoice", { description: "This invoice appears to already exist (same supplier + invoice number or date + amount)." });
        } else {
          toast.error("Failed to save purchase", { description: err.message });
        }
      },
    });
  };

  const update = (key: string, value: string | number) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const confidenceBadge = (score?: number) => {
    if (score == null) return null;
    if (score >= 0.85) return <Badge variant="outline" className="text-xs gap-1"><CheckCircle className="h-3 w-3" />{Math.round(score * 100)}%</Badge>;
    if (score >= 0.6) return <Badge variant="secondary" className="text-xs gap-1"><AlertTriangle className="h-3 w-3" />{Math.round(score * 100)}%</Badge>;
    return <Badge variant="destructive" className="text-xs gap-1"><AlertTriangle className="h-3 w-3" />{Math.round(score * 100)}%</Badge>;
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) resetForm(); }}>
        <DialogTrigger asChild>
          <Button className="gap-2">
            <Plus className="h-4 w-4" />
            Add Purchase
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {step === "upload" && "Add Purchase / Invoice"}
              {step === "review" && "Review Extracted Data"}
              {step === "form" && "Complete Purchase Details"}
            </DialogTitle>
          </DialogHeader>

          {/* STEP 1: Upload */}
          {step === "upload" && (
            <div className="space-y-4">
              <div className="rounded-lg border-2 border-dashed border-primary/30 bg-primary/5 p-8 text-center space-y-3">
                <ScanLine className="h-8 w-8 mx-auto text-primary" />
                <p className="text-sm text-muted-foreground">
                  Upload a photo or PDF of an invoice for full review
                </p>
                <div className="flex justify-center">
                  <Button type="button" variant="default" size="default" className="gap-2" onClick={handleScanRedirect}>
                    <Upload className="h-4 w-4" />
                    Upload Invoice
                  </Button>
                </div>
              </div>
              <div className="text-center">
                <Button variant="ghost" size="sm" onClick={() => setStep("form")}>
                  Or enter manually without scanning
                </Button>
              </div>
            </div>
          )}


          {/* STEP 2: Manual form (no scan) */}
          {step === "form" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmit();
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <Label>Supplier *</Label>
                  <Select value={form.supplier_id} onValueChange={(v) => update("supplier_id", v)}>
                    <SelectTrigger><SelectValue placeholder="Select supplier" /></SelectTrigger>
                    <SelectContent>
                      {suppliers.map((s) => (
                        <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label>Invoice Date *</Label>
                  <Input type="date" value={form.invoice_date || ""} onChange={(e) => update("invoice_date", e.target.value)} />
                </div>
                <div>
                  <Label>Invoice Number</Label>
                  <Input value={form.invoice_number || ""} onChange={(e) => update("invoice_number", e.target.value)} placeholder="Optional" />
                </div>
                <div>
                  <Label>Total Amount (DKK) *</Label>
                  <Input type="number" step="0.01" value={form.total_amount || ""} onChange={(e) => update("total_amount", parseFloat(e.target.value))} placeholder="0.00" />
                </div>
                <div>
                  <Label>VAT Amount (DKK)</Label>
                  <Input type="number" step="0.01" value={form.vat_amount || ""} onChange={(e) => update("vat_amount", parseFloat(e.target.value))} placeholder="Optional" />
                </div>
                <div>
                  <Label>Category *</Label>
                  <Select value={form.category} onValueChange={(v) => update("category", v)}>
                    <SelectTrigger><SelectValue placeholder="Select category" /></SelectTrigger>
                    <SelectContent>
                      {PURCHASE_CATEGORIES.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Venue *</Label>
                  {scopedLocation ? (
                    <div className="h-9 px-3 flex items-center rounded-md border bg-muted text-sm">{scopedLocation}</div>
                  ) : (
                    <Select value={form.location} onValueChange={(v) => update("location", v)}>
                      <SelectTrigger><SelectValue placeholder="Select venue" /></SelectTrigger>
                      <SelectContent>
                        {locations.map((l) => (
                          <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                <div>
                  <Label>Payment Date</Label>
                  <Input type="date" value={form.payment_date || ""} onChange={(e) => update("payment_date", e.target.value)} />
                </div>
                <div>
                  <Label>Status</Label>
                  <Select value={form.status || "received"} onValueChange={(v) => update("status", v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="received">Received</SelectItem>
                      <SelectItem value="paid">Paid</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="col-span-2">
                  <Label>Notes</Label>
                  <Textarea value={form.notes || ""} onChange={(e) => update("notes", e.target.value)} placeholder="Optional notes..." rows={2} />
                </div>
                <div className="col-span-2">
                  <Label>Attachment</Label>
                  <div className="flex items-center gap-2">
                    <Input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => setFile(e.target.files?.[0] || null)} className="flex-1" />
                    {file && <Upload className="h-4 w-4 text-muted-foreground" />}
                  </div>
                </div>
              </div>

              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setStep("upload")}>Back</Button>
                <Button type="submit" disabled={createPurchase.isPending || uploading}>
                  {createPurchase.isPending || uploading ? "Saving..." : "Save Purchase"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* New Supplier Confirmation Dialog */}
      <Dialog open={showSupplierConfirm} onOpenChange={setShowSupplierConfirm}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-primary" />
              Create New Supplier
            </DialogTitle>
            <DialogDescription>
              This supplier was not found in your database.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border bg-muted/50 p-4 space-y-2">
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">Name</span>
              <span className="text-sm font-medium">{pendingSupplier?.name}</span>
            </div>
            {pendingSupplier?.cvr && (
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">CVR</span>
                <span className="text-sm font-medium">{pendingSupplier.cvr}</span>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowSupplierConfirm(false)}>Cancel</Button>
            <Button onClick={handleConfirmCreateSupplier} disabled={createSupplier.isPending} className="gap-2">
              {createSupplier.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              Create Supplier
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
