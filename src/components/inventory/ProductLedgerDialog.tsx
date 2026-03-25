import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProductSetupDialog } from "./ProductSetupDialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { format, subDays } from "date-fns";
import { Loader2, TrendingUp, TrendingDown, ArrowRightLeft, AlertTriangle, Wrench, Save, Plus, Trash2, Package, ChevronDown, ChevronUp, ExternalLink, Pencil } from "lucide-react";
import { useMemo, useState } from "react";
import { resolveToBaseUnit, type PackConversionRow, decomposeToThreeLevels, analyseConversionChain } from "@/lib/packConversions";
import { toast } from "sonner";

const RANGE_OPTIONS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "180", label: "Last 180 days" },
] as const;

const STANDARD_BASE_UNITS = ["kg", "g", "liter", "litre", "l", "ml", "pcs"];

interface ProductLedgerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productId: string;
  productName: string;
  locationId?: string;
}

interface ConversionDraft {
  normalized_unit: string;
  base_unit: string;
  quantity_per_pack: string;
}

function PackagingSetupPanel({
  packConversions,
  baseUnit,
  productId,
  onOpenProductManager,
}: {
  packConversions: (PackConversionRow & { id?: string })[];
  baseUnit: string | null;
  productId: string;
  onOpenProductManager?: () => void;
}) {
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  // Editable drafts - mirrors DB rows
  const [drafts, setDrafts] = useState<Array<{
    id?: string;
    normalized_unit: string;
    base_unit: string;
    quantity_per_pack: string;
    _deleted?: boolean;
  }>>([]);

  const startEditing = () => {
    setDrafts(
      packConversions.map((c) => ({
        id: (c as any).id,
        normalized_unit: c.normalized_unit.toUpperCase(),
        base_unit: c.base_unit,
        quantity_per_pack: String(c.quantity_per_pack),
      }))
    );
    setEditing(true);
    setExpanded(true);
  };

  const addDraft = () => {
    setDrafts((prev) => [
      ...prev,
      { normalized_unit: "", base_unit: baseUnit || "pcs", quantity_per_pack: "" },
    ]);
  };

  const updateDraft = (idx: number, field: string, value: string) => {
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, [field]: value } : d)));
  };

  const markDeleted = (idx: number) => {
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, _deleted: true } : d)));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      // Delete removed rows
      const toDelete = drafts.filter((d) => d._deleted && d.id);
      for (const d of toDelete) {
        const { error } = await supabase.from("product_pack_conversions").delete().eq("id", d.id!);
        if (error) throw error;
      }

      // Upsert remaining rows
      const toSave = drafts.filter((d) => !d._deleted && d.normalized_unit.trim() && Number(d.quantity_per_pack) > 0);
      for (const d of toSave) {
        const row = {
          product_id: productId,
          normalized_unit: d.normalized_unit.trim().toUpperCase(),
          base_unit: d.base_unit.trim().toLowerCase(),
          quantity_per_pack: Number(d.quantity_per_pack),
          is_active: true,
        };
        if (d.id) {
          const { error } = await supabase.from("product_pack_conversions").update(row).eq("id", d.id);
          if (error) throw error;
        } else {
          const { error } = await supabase.from("product_pack_conversions").insert(row);
          if (error) throw error;
        }
      }

      // Recalculate
      await supabase.rpc("recalculate_inventory_balances");

      toast.success("Packaging saved & balances recalculated");
      queryClient.invalidateQueries({ queryKey: ["pack_conversions_ledger", productId] });
      queryClient.invalidateQueries({ queryKey: ["product_ledger"] });
      queryClient.invalidateQueries({ queryKey: ["stock_summary"] });
      queryClient.invalidateQueries({ queryKey: ["inventory_balances"] });
      queryClient.invalidateQueries({ queryKey: ["product_pack_conversions"] });
      setEditing(false);
    } catch (err: any) {
      toast.error("Save failed: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  // Build chain display
  const chainSteps = packConversions.map((c) => ({
    from: c.normalized_unit.toUpperCase(),
    qty: c.quantity_per_pack,
    to: c.base_unit,
    supplier: c.supplier_id || null,
  }));

  const chainString = useMemo(() => {
    if (chainSteps.length === 0) return null;
    const targetMap = new Map(chainSteps.map((s) => [s.from.toLowerCase(), s]));
    const allTargets = new Set(chainSteps.map((s) => s.to.toLowerCase()));
    const topUnits = chainSteps.filter((s) => !allTargets.has(s.from.toLowerCase()));
    if (topUnits.length === 0) return chainSteps.map((s) => `1 ${s.from} = ${s.qty} ${s.to}`).join("  •  ");

    const chains: string[] = [];
    for (const top of topUnits) {
      const parts = [`1 ${top.from}`];
      let current = top;
      const visited = new Set<string>();
      while (current && !visited.has(current.from.toLowerCase())) {
        visited.add(current.from.toLowerCase());
        parts.push(`${current.qty} ${current.to}`);
        const next = targetMap.get(current.to.toLowerCase());
        if (next && next.from.toLowerCase() !== current.from.toLowerCase()) {
          current = next;
        } else {
          break;
        }
      }
      chains.push(parts.join(" → "));
    }
    return chains.join("  |  ");
  }, [chainSteps]);

  const activeDrafts = drafts.filter((d) => !d._deleted);

  return (
    <div className="rounded-lg border p-3">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-2 w-full text-left"
      >
        <Package className="h-4 w-4 text-primary" />
        <span className="text-sm font-medium flex-1">Packaging Setup</span>
        {chainSteps.length > 0 ? (
          <Badge variant="secondary" className="text-xs">{chainSteps.length} rule(s)</Badge>
        ) : (
          <Badge variant="destructive" className="text-xs">No rules</Badge>
        )}
        {expanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
      </button>

      {!expanded && chainString && (
        <p className="text-xs text-muted-foreground mt-1 ml-6 font-mono">{chainString}</p>
      )}

      {expanded && !editing && (
        <div className="mt-3 space-y-2">
          {chainSteps.length === 0 ? (
            <p className="text-xs text-muted-foreground">No pack conversions defined for this product.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">From Unit</TableHead>
                  <TableHead className="text-xs text-right">Qty</TableHead>
                  <TableHead className="text-xs">To Unit</TableHead>
                  <TableHead className="text-xs">Scope</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {chainSteps.map((step, i) => (
                  <TableRow key={i}>
                    <TableCell className="font-mono text-xs font-semibold">{step.from}</TableCell>
                    <TableCell className="text-right text-xs">{step.qty}</TableCell>
                    <TableCell className="font-mono text-xs">{step.to}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{step.supplier ? "Supplier" : "Global"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {baseUnit && (
            <p className="text-xs text-muted-foreground">Product base unit: <span className="font-mono font-semibold">{baseUnit}</span></p>
          )}
          <div className="flex items-center gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={startEditing}>
              <Pencil className="h-3 w-3 mr-1" /> Edit
            </Button>
            {onOpenProductManager && (
              <Button variant="ghost" size="sm" onClick={onOpenProductManager}>
                <ExternalLink className="h-3 w-3 mr-1" /> Open Product Manager
              </Button>
            )}
          </div>
        </div>
      )}

      {expanded && editing && (
        <div className="mt-3 space-y-2">
          {activeDrafts.map((draft, idx) => {
            const realIdx = drafts.indexOf(draft);
            return (
              <div key={realIdx} className="flex items-end gap-2">
                <div className="flex-1">
                  <Label className="text-xs">Unit</Label>
                  <Input
                    value={draft.normalized_unit}
                    onChange={(e) => updateDraft(realIdx, "normalized_unit", e.target.value.toUpperCase())}
                    placeholder="e.g. KRT"
                    className="h-8 text-xs"
                  />
                </div>
                <span className="pb-2 text-xs text-muted-foreground">=</span>
                <div className="w-20">
                  <Label className="text-xs">Qty</Label>
                  <Input
                    type="number"
                    value={draft.quantity_per_pack}
                    onChange={(e) => updateDraft(realIdx, "quantity_per_pack", e.target.value)}
                    placeholder="4"
                    className="h-8 text-xs"
                    min="0"
                    step="any"
                  />
                </div>
                <span className="pb-2 text-xs text-muted-foreground">×</span>
                <div className="flex-1">
                  <Label className="text-xs">Target</Label>
                  <Input
                    value={draft.base_unit}
                    onChange={(e) => updateDraft(realIdx, "base_unit", e.target.value.toLowerCase())}
                    placeholder="e.g. kg"
                    className="h-8 text-xs"
                  />
                </div>
                <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => markDeleted(realIdx)}>
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            );
          })}
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={addDraft}>
              <Plus className="h-3 w-3 mr-1" /> Add rule
            </Button>
            <div className="flex-1" />
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Save className="h-3 w-3 mr-1" />}
              Save & Recalculate
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function InlineConversionFixer({
  productId,
  missingUnits,
  existingConversions,
  baseUnit,
  preferredTargetUnit,
}: {
  productId: string;
  missingUnits: string[];
  existingConversions: PackConversionRow[];
  baseUnit: string | null;
  preferredTargetUnit: string | null;
}) {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const defaultTarget = preferredTargetUnit || baseUnit || "pcs";
  const [drafts, setDrafts] = useState<ConversionDraft[]>(() =>
    missingUnits.map((u) => ({
      normalized_unit: u.toUpperCase(),
      base_unit: u.toLowerCase() === defaultTarget.toLowerCase() ? (baseUnit || "pcs") : defaultTarget,
      quantity_per_pack: "",
    }))
  );

  const addDraft = () => {
    setDrafts((prev) => [...prev, { normalized_unit: "", base_unit: defaultTarget, quantity_per_pack: "" }]);
  };

  const removeDraft = (idx: number) => {
    setDrafts((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateDraft = (idx: number, field: keyof ConversionDraft, value: string) => {
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, [field]: value } : d)));
  };

  // Collect all known units (from existing conversions + standard base units) for target dropdown
  const knownTargets = useMemo(() => {
    const set = new Set<string>(STANDARD_BASE_UNITS);
    for (const c of existingConversions) {
      set.add(c.normalized_unit.toLowerCase());
      set.add(c.base_unit.toLowerCase());
    }
    return Array.from(set).sort();
  }, [existingConversions]);

  const handleSave = async () => {
    const valid = drafts.filter(
      (d) => d.normalized_unit.trim() && d.base_unit.trim() && Number(d.quantity_per_pack) > 0
    );
    if (valid.length === 0) {
      toast.error("Please fill in at least one conversion with a valid quantity");
      return;
    }

    setSaving(true);
    try {
      const rows = valid.map((d) => ({
        product_id: productId,
        normalized_unit: d.normalized_unit.trim().toUpperCase(),
        base_unit: d.base_unit.trim().toLowerCase(),
        quantity_per_pack: Number(d.quantity_per_pack),
        is_active: true,
      }));

      const { error } = await supabase.from("product_pack_conversions").insert(rows);
      if (error) throw error;

      // Recalculate balances
      const { error: recalcError } = await supabase.rpc("recalculate_inventory_balances");
      if (recalcError) {
        console.warn("Recalculation warning:", recalcError.message);
      }

      toast.success(`Saved ${valid.length} conversion(s) and recalculated balances`);
      queryClient.invalidateQueries({ queryKey: ["pack_conversions_ledger", productId] });
      queryClient.invalidateQueries({ queryKey: ["product_ledger"] });
      queryClient.invalidateQueries({ queryKey: ["stock_summary"] });
      queryClient.invalidateQueries({ queryKey: ["inventory_balances"] });
      setShowForm(false);
    } catch (err: any) {
      toast.error(`Failed to save: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  if (!showForm) {
    return (
      <Button variant="outline" size="sm" className="mt-1" onClick={() => setShowForm(true)}>
        <Wrench className="h-3 w-3 mr-1" />
        Fix conversions now
      </Button>
    );
  }

  return (
    <div className="mt-2 space-y-3 rounded-md border border-yellow-500/20 bg-background p-3">
      <p className="text-xs font-medium">Define pack conversions for this product:</p>
      {drafts.map((draft, idx) => (
        <div key={idx} className="flex items-end gap-2">
          <div className="flex-1">
            <Label className="text-xs">Unit</Label>
            <Input
              value={draft.normalized_unit}
              onChange={(e) => updateDraft(idx, "normalized_unit", e.target.value.toUpperCase())}
              placeholder="e.g. KRT"
              className="h-8 text-xs"
            />
          </div>
          <span className="pb-2 text-xs text-muted-foreground">=</span>
          <div className="w-20">
            <Label className="text-xs">Qty</Label>
            <Input
              type="number"
              value={draft.quantity_per_pack}
              onChange={(e) => updateDraft(idx, "quantity_per_pack", e.target.value)}
              placeholder="4"
              className="h-8 text-xs"
              min="0"
              step="any"
            />
          </div>
          <span className="pb-2 text-xs text-muted-foreground">×</span>
          <div className="flex-1">
            <Label className="text-xs">Target unit</Label>
            <Select value={draft.base_unit} onValueChange={(v) => updateDraft(idx, "base_unit", v)}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {knownTargets.map((u) => (
                  <SelectItem key={u} value={u}>{u}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => removeDraft(idx)}>
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      ))}
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={addDraft}>
          <Plus className="h-3 w-3 mr-1" /> Add row
        </Button>
        <div className="flex-1" />
        <Button variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
        <Button size="sm" onClick={handleSave} disabled={saving}>
          {saving ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Save className="h-3 w-3 mr-1" />}
          Save & Recalculate
        </Button>
      </div>
    </div>
  );
}

export function ProductLedgerDialog({ open, onOpenChange, productId, productName, locationId }: ProductLedgerDialogProps) {
  const [rangeDays, setRangeDays] = useState("90");
  
  const since = subDays(new Date(), Number(rangeDays)).toISOString();

  const { data: product } = useQuery({
    queryKey: ["product_detail", productId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("supplier_code, base_unit")
        .eq("id", productId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: open,
  });

  const supplierCode = product?.supplier_code || "";
  const baseUnit = product?.base_unit || null;

  const { data: packConversions = [] } = useQuery({
    queryKey: ["pack_conversions_ledger", productId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("product_pack_conversions")
        .select("*")
        .eq("product_id", productId)
        .eq("is_active", true);
      if (error) throw error;
      return data || [];
    },
    enabled: open,
  });

  // All-time movements for summary totals (not filtered by time range)
  const { data: allMovements = [] } = useQuery({
    queryKey: ["product_ledger_all", productId, locationId],
    queryFn: async () => {
      let query = supabase
        .from("inventory_movements")
        .select("id, product_id, qty, unit_cost, supplier_qty, supplier_unit, movement_type, created_at, location_id, reference_id, reference_type, unit_id, units(code)")
        .eq("product_id", productId)
        .order("created_at", { ascending: false });
      if (locationId) query = query.eq("location_id", locationId);
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },
    enabled: open,
  });

  // Time-filtered movements for the table display
  const { data: movements = [], isLoading } = useQuery({
    queryKey: ["product_ledger", productId, locationId, rangeDays],
    queryFn: async () => {
      let query = supabase
        .from("inventory_movements")
        .select("id, product_id, qty, unit_cost, supplier_qty, supplier_unit, movement_type, created_at, location_id, reference_id, reference_type, unit_id, units(code)")
        .eq("product_id", productId)
        .gte("created_at", since)
        .order("created_at", { ascending: false });
      if (locationId) query = query.eq("location_id", locationId);
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },
    enabled: open,
  });

  const purchaseIds = useMemo(() => {
    const ids = new Set<string>();
    for (const mv of movements) {
      if (mv.reference_id && (mv.reference_type === "purchase" || mv.reference_type === "invoice")) {
        ids.add(mv.reference_id);
      }
    }
    return Array.from(ids);
  }, [movements]);

  const { data: supplierMap = {} } = useQuery({
    queryKey: ["ledger_supplier_map", purchaseIds],
    queryFn: async () => {
      if (purchaseIds.length === 0) return {} as Record<string, string>;
      const map: Record<string, string> = {};
      for (let i = 0; i < purchaseIds.length; i += 100) {
        const batch = purchaseIds.slice(i, i + 100);
        const { data } = await supabase
          .from("purchases")
          .select("id, suppliers(name)")
          .in("id", batch);
        if (data) {
          for (const p of data) {
            const supplierName = (p.suppliers as any)?.name || "";
            if (supplierName) map[p.id] = supplierName;
          }
        }
      }
      return map;
    },
    enabled: purchaseIds.length > 0,
  });

  // Fetch original invoice line names for merged product visibility
  const { data: invoiceLineNames = {} } = useQuery({
    queryKey: ["ledger_invoice_line_names", productId, purchaseIds],
    queryFn: async () => {
      if (purchaseIds.length === 0) return {} as Record<string, string>;
      const map: Record<string, string> = {};
      for (let i = 0; i < purchaseIds.length; i += 100) {
        const batch = purchaseIds.slice(i, i + 100);
        const { data } = await supabase
          .from("purchase_line_items")
          .select("purchase_id, raw_product_name, description")
          .eq("final_product_id", productId)
          .in("purchase_id", batch);
        if (data) {
          for (const li of data) {
            // Key by purchase_id so we can show the original name per movement
            map[li.purchase_id] = li.raw_product_name || li.description || "";
          }
        }
      }
      return map;
    },
    enabled: purchaseIds.length > 0,
  });

  // === UNIFIED 3-LEVEL SYSTEM using analyseConversionChain + decomposeToThreeLevels ===
  const chainAnalysis = useMemo(
    () => analyseConversionChain(packConversions as PackConversionRow[]),
    [packConversions]
  );

  const unitLabels = useMemo(() => ({
    bulk: chainAnalysis.bulkUnit || null,
    operational: chainAnalysis.operationalUnit || null,
    measurement: chainAnalysis.measurementUnit || baseUnit || null,
  }), [chainAnalysis, baseUnit]);

  const displayUnit = unitLabels.operational || unitLabels.measurement || baseUnit || "pcs";

  // Convert a movement to all 3 levels using the unified engine
  const getThreeLevels = (mv: { qty: number; supplier_qty?: number | null; supplier_unit?: string | null; units?: { code: string } | null }) => {
    const inputUnit = mv.supplier_unit || mv.units?.code || baseUnit || "";
    const inputQty = mv.supplier_qty != null ? Number(mv.supplier_qty) : Number(mv.qty);
    const sign = mv.qty >= 0 ? 1 : -1;
    const absQty = Math.abs(inputQty);

    const result = decomposeToThreeLevels(absQty, inputUnit, packConversions as PackConversionRow[]);

    // When decomposition fails (unrecognised unit like "bottle") but we have a valid chain,
    // treat the raw qty as the operational level and derive bulk + measurement from chain multipliers.
    if (!result.resolved && chainAnalysis.chain.length > 0) {
      const opQty = result.operational?.qty ?? absQty;
      if (!result.bulk && chainAnalysis.bulkUnit && chainAnalysis.bulkToOperational) {
        result.bulk = { qty: Number((opQty / chainAnalysis.bulkToOperational).toFixed(4)), unit: chainAnalysis.bulkUnit };
      }
      if (!result.measurement && chainAnalysis.measurementUnit && chainAnalysis.operationalToMeasurement) {
        result.measurement = { qty: Number((opQty * chainAnalysis.operationalToMeasurement).toFixed(4)), unit: chainAnalysis.measurementUnit };
      }
      if (!result.operational && chainAnalysis.operationalUnit) {
        result.operational = { qty: opQty, unit: chainAnalysis.operationalUnit };
      }
    }

    return {
      bulk: result.bulk ? sign * result.bulk.qty : null,
      operational: result.operational ? sign * result.operational.qty : null,
      measurement: result.measurement ? sign * result.measurement.qty : null,
    };
  };

  // For balance tracking, use operational qty as the "main" qty
  const getDisplayQty = (mv: typeof movements[0]) => {
    const levels = getThreeLevels(mv);
    return levels.operational ?? levels.measurement ?? levels.bulk ?? Number(mv.qty);
  };

  const unitCodes = useMemo(() => {
    const codes = new Set<string>();
    for (const mv of movements) {
      const unit = (mv.supplier_unit || mv.units?.code || baseUnit || "").toLowerCase();
      codes.add(unit);
    }
    return codes;
  }, [movements]);
  const hasMixedUnits = unitCodes.size > 1;
  const hasConversions = hasMixedUnits
    ? [...unitCodes].every((u) => {
        const result = resolveToBaseUnit(u, 1, packConversions as PackConversionRow[]);
        return result.unit !== u || u === (baseUnit || "").toLowerCase() || STANDARD_BASE_UNITS.includes(u);
      })
    : true;

  const preferredTargetUnit = useMemo(() => {
    const inventoryConversion = (packConversions as PackConversionRow[]).find((c) =>
      STANDARD_BASE_UNITS.includes(c.base_unit.toLowerCase())
    );
    return inventoryConversion?.normalized_unit?.toLowerCase() || null;
  }, [packConversions]);

  const missingUnits = useMemo(() => {
    if (!hasMixedUnits) return [];
    return [...unitCodes].filter((u) => {
      if (u === (baseUnit || "").toLowerCase()) return false;
      if (STANDARD_BASE_UNITS.includes(u)) return false;
      const result = resolveToBaseUnit(u, 1, packConversions as PackConversionRow[]);
      return result.unit === u;
    });
  }, [unitCodes, hasMixedUnits, baseUnit, packConversions]);




  // Compute 3-level totals for summary cards
  const allTimeLevels = useMemo(() => {
    let bulkIn = 0, bulkOut = 0, opIn = 0, opOut = 0, measIn = 0, measOut = 0;
    for (const mv of allMovements) {
      const levels = getThreeLevels(mv);
      if (levels.bulk != null) { if (levels.bulk >= 0) bulkIn += levels.bulk; else bulkOut += Math.abs(levels.bulk); }
      if (levels.operational != null) { if (levels.operational >= 0) opIn += levels.operational; else opOut += Math.abs(levels.operational); }
      if (levels.measurement != null) { if (levels.measurement >= 0) measIn += levels.measurement; else measOut += Math.abs(levels.measurement); }
    }
    return {
      bulkIn, bulkOut, bulkNet: bulkIn - bulkOut,
      opIn, opOut, opNet: opIn - opOut,
      measIn, measOut, measNet: measIn - measOut,
    };
  }, [allMovements, packConversions, unitLabels]);

  const [showSetupDialog, setShowSetupDialog] = useState(false);
  const sortedAsc = [...movements].reverse();
  let runningQty = 0;
  const rows = sortedAsc.map((mv) => {
    const displayQty = getDisplayQty(mv);
    runningQty += displayQty;
    return { ...mv, balance: runningQty, displayQty };
  });
  rows.reverse();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="text-lg">{productName} — Ledger</DialogTitle>
            <Button
              size="sm"
              variant="outline"
              className="shrink-0"
              onClick={() => setShowSetupDialog(true)}
            >
              <Pencil className="h-3.5 w-3.5 mr-1" /> Edit Product
            </Button>
          </div>
        </DialogHeader>
        <div className="flex items-center justify-end -mt-2 mb-1 gap-2">
          <Select value={rangeDays} onValueChange={setRangeDays}>
            <SelectTrigger className="w-[150px] h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RANGE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Mixed units warning with inline fix */}
        {hasMixedUnits && !hasConversions && (
          <div className="rounded-md border border-yellow-500/30 bg-yellow-500/10 p-3">
            <div className="flex items-center gap-2 text-xs text-yellow-700 dark:text-yellow-400">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Mixed units detected ({[...unitCodes].map(u => u.toUpperCase()).join(", ")}) without full pack conversions. Totals may be inaccurate.
              </span>
            </div>
            <InlineConversionFixer
              productId={productId}
              missingUnits={missingUnits}
              existingConversions={packConversions as PackConversionRow[]}
              baseUnit={baseUnit}
              preferredTargetUnit={preferredTargetUnit}
            />
          </div>
        )}

        {/* Summary cards - always show all 3 levels */}
        <div className="grid grid-cols-3 gap-3 my-2">
          <div className="rounded-lg border p-3 text-center">
            <TrendingUp className="h-4 w-4 mx-auto mb-1 text-green-600 dark:text-green-400" />
            <p className="text-xs text-muted-foreground">Total In</p>
            {unitLabels.bulk && <p className="text-sm font-semibold text-green-600 dark:text-green-400">+{allTimeLevels.bulkIn.toFixed(1)} {unitLabels.bulk}</p>}
            {unitLabels.operational && <p className={`${unitLabels.bulk ? "text-xs" : "text-sm font-semibold"} text-green-600 dark:text-green-400`}>+{allTimeLevels.opIn.toFixed(1)} {unitLabels.operational}</p>}
            <p className={`${!unitLabels.bulk && !unitLabels.operational ? "text-sm font-semibold" : "text-xs"} text-green-600 dark:text-green-400`}>+{allTimeLevels.measIn.toFixed(1)} {unitLabels.measurement}</p>
          </div>
          <div className="rounded-lg border p-3 text-center">
            <TrendingDown className="h-4 w-4 mx-auto mb-1 text-red-600 dark:text-red-400" />
            <p className="text-xs text-muted-foreground">Total Out</p>
            {unitLabels.bulk && <p className="text-sm font-semibold text-red-600 dark:text-red-400">-{allTimeLevels.bulkOut.toFixed(1)} {unitLabels.bulk}</p>}
            {unitLabels.operational && <p className={`${unitLabels.bulk ? "text-xs" : "text-sm font-semibold"} text-red-600 dark:text-red-400`}>-{allTimeLevels.opOut.toFixed(1)} {unitLabels.operational}</p>}
            <p className={`${!unitLabels.bulk && !unitLabels.operational ? "text-sm font-semibold" : "text-xs"} text-red-600 dark:text-red-400`}>-{allTimeLevels.measOut.toFixed(1)} {unitLabels.measurement}</p>
          </div>
          <div className="rounded-lg border p-3 text-center">
            <ArrowRightLeft className="h-4 w-4 mx-auto mb-1 text-primary" />
            <p className="text-xs text-muted-foreground">Net Change</p>
            {unitLabels.bulk && <p className={`text-sm font-semibold ${allTimeLevels.bulkNet >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>{allTimeLevels.bulkNet >= 0 ? "+" : ""}{allTimeLevels.bulkNet.toFixed(1)} {unitLabels.bulk}</p>}
            {unitLabels.operational && <p className={`${unitLabels.bulk ? "text-xs" : "text-sm font-semibold"} ${allTimeLevels.opNet >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>{allTimeLevels.opNet >= 0 ? "+" : ""}{allTimeLevels.opNet.toFixed(1)} {unitLabels.operational}</p>}
            <p className={`${!unitLabels.bulk && !unitLabels.operational ? "text-sm font-semibold" : "text-xs"} ${allTimeLevels.measNet >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>{allTimeLevels.measNet >= 0 ? "+" : ""}{allTimeLevels.measNet.toFixed(1)} {unitLabels.measurement}</p>
          </div>
        </div>

        {/* Packaging Setup - always visible */}
        <PackagingSetupPanel
          packConversions={packConversions as (PackConversionRow & { id?: string })[]}
          baseUnit={baseUnit}
          productId={productId}
          onOpenProductManager={() => setShowSetupDialog(true)}
        />

        <Separator />

        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">No movements in the last {rangeDays} days.</p>
        ) : (
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
              <TableRow>
                  <TableHead>Product Code</TableHead>
                  <TableHead>Invoice Name</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Type</TableHead>
                  {unitLabels.bulk && <TableHead className="text-right">{unitLabels.bulk}</TableHead>}
                  {unitLabels.operational && <TableHead className="text-right">{unitLabels.operational}</TableHead>}
                  <TableHead className="text-right">{unitLabels.measurement}</TableHead>
                  <TableHead className="text-right">Unit Cost (per)</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Balance ({displayUnit})</TableHead>
                  <TableHead>Source</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((mv) => {
                  const rawQty = Number(mv.qty);
                  const unitCost = mv.unit_cost != null ? Number(mv.unit_cost) : null;
                  const totalCost = rawQty * (unitCost || 0);
                  const levels = getThreeLevels(mv);
                  const fmtLevel = (val: number | null) => {
                    if (val == null) return <span className="text-muted-foreground">—</span>;
                    const color = val >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400";
                    return <span className={color}>{val >= 0 ? "+" : ""}{val.toFixed(1)}</span>;
                  };
                  return (
                    <TableRow key={mv.id}>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {supplierCode || <span className="italic">—</span>}
                      </TableCell>
                      <TableCell className="text-xs max-w-[160px] truncate" title={mv.reference_id ? invoiceLineNames[mv.reference_id] || "" : ""}>
                        {mv.reference_id && invoiceLineNames[mv.reference_id]
                          ? invoiceLineNames[mv.reference_id]
                          : <span className="text-muted-foreground italic">—</span>}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {format(new Date(mv.created_at), "dd-MM-yyyy")}
                      </TableCell>
                      <TableCell>
                        <Badge variant={mv.movement_type === "purchase" ? "default" : "secondary"} className="text-xs">
                          {mv.movement_type}
                        </Badge>
                      </TableCell>
                      {unitLabels.bulk && <TableCell className="text-right text-xs">{fmtLevel(levels.bulk)}</TableCell>}
                      {unitLabels.operational && <TableCell className="text-right text-xs">{fmtLevel(levels.operational)}</TableCell>}
                      <TableCell className="text-right text-xs">{fmtLevel(levels.measurement)}</TableCell>
                      <TableCell className="text-right text-xs">
                        {unitCost != null ? (
                          <span>{unitCost.toFixed(2)} <span className="text-muted-foreground">/{mv.units?.code || "?"}</span></span>
                        ) : "—"}
                      </TableCell>
                      <TableCell className="text-right text-sm font-medium">
                        {Math.abs(totalCost) > 0 ? `${totalCost.toLocaleString("da-DK", { minimumFractionDigits: 2 })} DKK` : "—"}
                      </TableCell>
                      <TableCell className="text-right font-semibold text-sm">
                        {mv.balance.toFixed(1)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {mv.reference_id && supplierMap[mv.reference_id]
                          ? supplierMap[mv.reference_id]
                          : mv.reference_type || "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <p className="text-xs text-muted-foreground mt-1">{rows.length} movements in last {rangeDays} days</p>

        <ProductSetupDialog
          productId={productId}
          open={showSetupDialog}
          onOpenChange={setShowSetupDialog}
        />
      </DialogContent>
    </Dialog>
  );
}