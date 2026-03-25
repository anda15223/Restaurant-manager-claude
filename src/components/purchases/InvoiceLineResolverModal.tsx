import { useState, useMemo, useEffect } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Collapsible, CollapsibleContent, CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ProductCombobox } from "@/components/inventory/ProductCombobox";
import { detectPackaging, normalizePurchaseLine } from "@/lib/parsePackaging";
import { Loader2, Lightbulb, Package, ChevronDown, ChevronRight, SkipForward } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export interface ResolverLineItem {
  index: number;
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  productCode?: string | null;
  reason: "missing_mapping" | "missing_conversion";
  productId: string | null;
  grossWeight?: number | null;
  netWeight?: number | null;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  line: ResolverLineItem;
  supplierId: string | null;
  products: Array<{ id: string; name: string; display_name?: string | null; base_unit?: string | null }>;
  onResolved: (result: {
    lineIndex: number;
    productId: string | null;
    purchaseUnit: string;
    containsQty: number;
    baseUnit: string;
    normalizedQty: number;
    normalizedUnitCost: number | null;
    confidence: number;
    multiplier: number | null;
  }) => void;
}

export function InvoiceLineResolverModal({ open, onOpenChange, line, supplierId, products, onResolved }: Props) {
  const detected = useMemo(() => detectPackaging(line.description, line.unit), [line.description, line.unit]);

  const [productId, setProductId] = useState<string | null>(line.productId);
  const [purchaseUnit, setPurchaseUnit] = useState(detected.purchaseUnit || line.unit || "package");
  const [containsQty, setContainsQty] = useState<string>(
    detected.containsQty != null ? String(detected.containsQty) : ""
  );
  const [baseUnit, setBaseUnit] = useState<string>(detected.baseUnit || "pcs");
  const [saving, setSaving] = useState(false);
  const [productSectionOpen, setProductSectionOpen] = useState(false);

  // Reset state when line changes
  useEffect(() => {
    setProductId(line.productId);
    const d = detectPackaging(line.description, line.unit);
    setPurchaseUnit(d.purchaseUnit || line.unit || "package");
    setContainsQty(d.containsQty != null ? String(d.containsQty) : "");
    setBaseUnit(d.baseUnit || "pcs");
    setProductSectionOpen(!!line.productId);
  }, [line.index, line.description]); // eslint-disable-line react-hooks/exhaustive-deps

  const containsQtyNum = parseFloat(containsQty) || 0;
  const invoiceQty = line.quantity || 1;
  const lineTotal = line.totalPrice || (invoiceQty * (line.unitPrice || 0));

  const normalized = useMemo(() => {
    return normalizePurchaseLine({
      lineTotal,
      invoiceQty,
      detectedContainsQty: containsQtyNum || null,
      detectedBaseUnit: baseUnit as any,
      grossWeight: line.grossWeight,
      netWeight: line.netWeight,
    });
  }, [lineTotal, invoiceQty, containsQtyNum, baseUnit, line.grossWeight, line.netWeight]);

  // Packaging is the only requirement — product is optional
  const canSave = containsQtyNum > 0 && baseUnit;

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      // 1. Save pack conversion (only if product is selected)
      if (productId) {
        await supabase
          .from("product_pack_conversions")
          .insert({
            product_id: productId,
            normalized_unit: purchaseUnit.toLowerCase(),
            quantity_per_pack: containsQtyNum,
            base_unit: baseUnit,
            conversion_source: detected.confidence >= 0.3 ? "auto_detected" : "manual",
          });
      }

      // 2. Save supplier packaging rule (works with or without product_id)
      if (supplierId) {
        await supabase
          .from("supplier_packaging_rules")
          .insert({
            supplier_id: supplierId,
            product_id: productId, // can be null
            raw_description_pattern: line.description.slice(0, 300),
            purchase_unit: purchaseUnit,
            contains_qty: containsQtyNum,
            base_unit: baseUnit,
            multiplier: detected.multiplier,
            source: detected.confidence >= 0.3 ? "confirmed_from_invoice" : "manual",
            confidence: detected.confidence,
          });

        // 3. Save supplier product mapping (only if product is selected)
        if (productId) {
          const code = line.productCode?.trim() || line.description.slice(0, 100);
          await supabase
            .from("supplier_product_map")
            .upsert({
              supplier_id: supplierId,
              supplier_product_code: code,
              supplier_product_name: line.description.slice(0, 200),
              inventory_product_id: productId,
            }, { onConflict: "supplier_id,supplier_product_code" });
        }
      }

      onResolved({
        lineIndex: line.index,
        productId, // can be null
        purchaseUnit,
        containsQty: containsQtyNum,
        baseUnit,
        normalizedQty: normalized.normalizedQty || (invoiceQty * containsQtyNum),
        normalizedUnitCost: normalized.normalizedUnitCost,
        confidence: detected.confidence,
        multiplier: detected.multiplier,
      });

      const matchedProduct = productId ? products.find((p) => p.id === productId) : null;
      const productLabel = matchedProduct
        ? ` → ${matchedProduct.display_name || matchedProduct.name}`
        : " (product deferred)";
      toast.success(
        `✅ Resolved: "${line.description.slice(0, 30)}…"${productLabel} (1 ${purchaseUnit} = ${containsQtyNum} ${baseUnit})`
      );
      onOpenChange(false);
    } catch (err: any) {
      toast.error("Failed to save: " + (err.message || "Unknown error"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="h-5 w-5" /> Resolve Line
          </DialogTitle>
          <DialogDescription>
            Define packaging conversion for this invoice line. Product mapping is optional — you can assign products later.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Raw description */}
          <div className="rounded-md border bg-muted/30 p-3">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Invoice Line</p>
            <p className="text-sm font-medium">{line.description}</p>
            <div className="flex gap-4 mt-2 text-xs text-muted-foreground">
              <span>Qty: <span className="font-mono font-medium text-foreground">{line.quantity ?? "—"}</span></span>
              <span>Unit: <span className="font-mono font-medium text-foreground">{line.unit || "—"}</span></span>
              <span>Total: <span className="font-mono font-medium text-foreground">{lineTotal.toFixed(2)} DKK</span></span>
            </div>
          </div>

          {/* Auto-detection badge */}
          {detected.notes.length > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-green-500/30 bg-green-500/5 p-3">
              <Lightbulb className="h-4 w-4 text-green-600 dark:text-green-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-medium text-green-700 dark:text-green-400">Auto-detected packaging</p>
                <ul className="text-xs text-muted-foreground mt-1 space-y-0.5">
                  {detected.notes.map((n, i) => (
                    <li key={i}>• {n}</li>
                  ))}
                </ul>
                <Badge variant="outline" className="mt-1.5 text-[10px]">
                  Confidence: {Math.round(detected.confidence * 100)}%
                </Badge>
              </div>
            </div>
          )}

          {/* Section 1: PACKAGING (PRIMARY) */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-foreground">Packaging Conversion</p>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Purchase Unit</Label>
                <Input
                  value={purchaseUnit}
                  onChange={(e) => setPurchaseUnit(e.target.value)}
                  placeholder="package"
                  className="h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Contains Qty</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={containsQty}
                  onChange={(e) => setContainsQty(e.target.value)}
                  placeholder="e.g. 300"
                  className="h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Base Unit</Label>
                <Select value={baseUnit} onValueChange={setBaseUnit}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pcs">pcs</SelectItem>
                    <SelectItem value="ml">ml</SelectItem>
                    <SelectItem value="liter">liter</SelectItem>
                    <SelectItem value="kg">kg</SelectItem>
                    <SelectItem value="g">g</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Normalized preview */}
          {containsQtyNum > 0 && (
            <div className="rounded-md border bg-muted/30 p-3 space-y-1">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Normalized Result</p>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Quantity</p>
                  <p className="font-mono font-semibold">
                    {(normalized.normalizedQty || (invoiceQty * containsQtyNum)).toFixed(2)} {baseUnit}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Unit Cost</p>
                  <p className="font-mono font-semibold">
                    {normalized.normalizedUnitCost != null
                      ? `${normalized.normalizedUnitCost.toFixed(4)} DKK/${baseUnit}`
                      : "—"}
                  </p>
                </div>
              </div>
              {line.grossWeight && line.netWeight && (
                <div className="pt-1 border-t mt-2">
                  <p className="text-xs text-muted-foreground">
                    Yield: {Math.round((line.netWeight / line.grossWeight) * 100)}%
                    ({line.netWeight} kg net / {line.grossWeight} kg gross)
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Section 2: PRODUCT (OPTIONAL — collapsible) */}
          <Collapsible open={productSectionOpen} onOpenChange={setProductSectionOpen}>
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex items-center gap-2 w-full text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors py-1"
              >
                {productSectionOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                Product Mapping
                <Badge variant="outline" className="text-[10px] ml-1">Optional</Badge>
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-2 pt-2">
              <ProductCombobox
                products={products}
                value={productId}
                onValueChange={setProductId}
                placeholder="Search products or skip..."
                onCreateNew={async (name) => {
                  try {
                    const cleaned = name.trim();
                    const { data, error } = await supabase
                      .from("products")
                      .insert({ name: cleaned, display_name: cleaned })
                      .select("id")
                      .single();
                    if (error) throw error;
                    setProductId(data.id);
                    toast.success(`Created product "${cleaned}"`);
                  } catch (err: any) {
                    toast.error("Failed to create product: " + (err.message || "Unknown error"));
                  }
                }}
              />
              <p className="text-xs text-muted-foreground">
                You can assign a product now or skip — packaging will be saved either way. Products can be linked later in the Product Manager.
              </p>
            </CollapsibleContent>
          </Collapsible>
        </div>

        <DialogFooter className="mt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            onClick={handleSave}
            disabled={!canSave || saving}
            className="gap-1.5"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {saving
              ? "Saving…"
              : `Confirm: 1 ${purchaseUnit} = ${containsQtyNum || "?"} ${baseUnit}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
