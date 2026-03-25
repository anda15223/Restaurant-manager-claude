import { useState, useRef, useMemo, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, Pencil, Image, Upload, Package, Link2, Eye, EyeOff, Plus, Trash2, BoxIcon, GitMerge, AlertTriangle, CheckCircle2, ShieldCheck, BarChart3, ChevronLeft, ChevronRight, Zap, Inbox } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { resolveToBaseUnit } from "@/lib/packConversions";
import { ProductLedgerDialog } from "./ProductLedgerDialog";
import { ProductMergePanel } from "./ProductMergePanel";
import { UnmappedItemsPanel } from "./UnmappedItemsPanel";




interface ProductWithDetails {
  id: string;
  name: string;
  display_name: string | null;
  base_unit: string | null;
  category: string | null;
  storage_type: string | null;
  image_url: string | null;
  is_active: boolean;
  setup_complete: boolean;
  supplier_code: string | null;
  created_at: string;
  alias_count: number;
  invoice_line_count: number;
}

interface PackConversion {
  id: string;
  product_id: string;
  normalized_unit: string;
  base_unit: string;
  quantity_per_pack: number;
  supplier_id: string | null;
  is_active: boolean;
  notes: string | null;
  suppliers?: { name: string } | null;
}

function useProductsWithDetails(locationName?: string) {
  return useQuery({
    queryKey: ["products_with_details", locationName],
    queryFn: async () => {
      let productIds: string[] | null = null;

      // If scoped to a location, fetch products from location_products AND inventory_movements
      if (locationName) {
        const productIdSet = new Set<string>();

        // 1. Products linked via location_products
        const { data: locRow } = await supabase
          .from("locations")
          .select("id")
          .eq("name", locationName)
          .maybeSingle();
        if (locRow) {
          const { data: lp } = await supabase
            .from("location_products")
            .select("product_id")
            .eq("location_id", locRow.id);
          (lp || []).forEach((r: any) => productIdSet.add(r.product_id));
        }

        // 2. Products with inventory movements at this location's cost center
        const { data: ccRow } = await supabase
          .from("cost_centers")
          .select("id")
          .eq("name", locationName)
          .maybeSingle();
        if (ccRow) {
          const { data: mvProducts } = await supabase
            .from("inventory_movements")
            .select("product_id")
            .eq("location_id", ccRow.id);
          (mvProducts || []).forEach((r: any) => productIdSet.add(r.product_id));
        }

        // 3. Products from inventory_snapshots for this location
        if (locRow) {
          const { data: snapProducts } = await supabase
            .from("inventory_snapshots")
            .select("product_id")
            .eq("location_id", locRow.id);
          (snapProducts || []).forEach((r: any) => productIdSet.add(r.product_id));
        }

        productIds = Array.from(productIdSet);
        if (productIds.length === 0) return [] as ProductWithDetails[];
      }

      let query = supabase.from("products").select("*").order("name");
      if (productIds) {
        query = query.in("id", productIds);
      }
      const { data: products, error } = await query;
      if (error) throw error;

      const { data: aliases } = await supabase
        .from("product_aliases")
        .select("product_id");

      const { data: lineItems } = await supabase
        .from("purchase_line_items")
        .select("final_product_id")
        .not("final_product_id", "is", null);

      const aliasCounts: Record<string, number> = {};
      aliases?.forEach((a: any) => {
        aliasCounts[a.product_id] = (aliasCounts[a.product_id] || 0) + 1;
      });

      const lineCounts: Record<string, number> = {};
      lineItems?.forEach((l: any) => {
        lineCounts[l.final_product_id] = (lineCounts[l.final_product_id] || 0) + 1;
      });

      return (products as any[]).map((p) => ({
        ...p,
        alias_count: aliasCounts[p.id] || 0,
        invoice_line_count: lineCounts[p.id] || 0,
      })) as ProductWithDetails[];
    },
  });
}

function useProductAliases(productId: string | null) {
  return useQuery({
    queryKey: ["product_aliases", productId],
    queryFn: async () => {
      if (!productId) return [];
      const { data, error } = await supabase
        .from("product_aliases")
        .select("*, suppliers(name)")
        .eq("product_id", productId)
        .order("alias_name");
      if (error) throw error;
      return data;
    },
    enabled: !!productId,
  });
}

function usePackConversions(productId: string | null) {
  return useQuery({
    queryKey: ["pack_conversions", productId],
    queryFn: async () => {
      if (!productId) return [];
      const { data, error } = await supabase
        .from("product_pack_conversions")
        .select("*, suppliers(name)")
        .eq("product_id", productId)
        .order("normalized_unit");
      if (error) throw error;
      return data as PackConversion[];
    },
    enabled: !!productId,
  });
}

function useSuppliers() {
  return useQuery({
    queryKey: ["suppliers_list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("suppliers")
        .select("id, name")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data;
    },
  });
}

function PackConversionsPanel({ productId, baseUnit, onBaseUnitChange, setupComplete, onSetupComplete }: { productId: string; baseUnit: string | null; onBaseUnitChange: (unit: string) => void; setupComplete: boolean; onSetupComplete: (val: boolean) => void }) {
  const queryClient = useQueryClient();
  const { data: conversions = [], isLoading } = usePackConversions(productId);
  const { data: suppliers = [] } = useSuppliers();
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // New conversion form state
  const [newUnit, setNewUnit] = useState("");
  const [newBaseUnit, setNewBaseUnit] = useState("");
  const [newQty, setNewQty] = useState("");
  const [newSupplierId, setNewSupplierId] = useState<string>("");
  const [newNotes, setNewNotes] = useState("");

  // Edit form state
  const [editUnit, setEditUnit] = useState("");
  const [editBaseUnitVal, setEditBaseUnitVal] = useState("");
  const [editQty, setEditQty] = useState("");
  const [editSupplierId, setEditSupplierId] = useState("");
  const [editNotes, setEditNotes] = useState("");

  // Inventory unit state (the smallest operational unit like bottle, bag, piece)
  const [inventoryUnitName, setInventoryUnitName] = useState("");
  const [inventoryUnitQty, setInventoryUnitQty] = useState("");
  const [editingInventoryUnit, setEditingInventoryUnit] = useState(false);

  // Derive measurement unit (kg/g/l/ml/pcs) from base_unit on the product
  const measurementUnit = baseUnit?.toLowerCase() || "";
  const STANDARD_UNITS = ["kg", "g", "liter", "ml", "pcs"];
  const isMeasurementSet = STANDARD_UNITS.includes(measurementUnit);

  // Find the inventory unit conversion (a conversion where base_unit is a standard measurement unit)
  const inventoryUnitConversion = useMemo(() => {
    return conversions.find(c => STANDARD_UNITS.includes(c.base_unit.toLowerCase()));
  }, [conversions]);

  // The actual inventory unit name
  const activeInventoryUnit = inventoryUnitConversion?.normalized_unit || null;

  // Packaging conversions (conversions that convert to the inventory unit, not directly to measurement)
  const packagingConversions = useMemo(() => {
    if (!activeInventoryUnit) return conversions.filter(c => !STANDARD_UNITS.includes(c.base_unit.toLowerCase()));
    return conversions.filter(c => c.id !== inventoryUnitConversion?.id);
  }, [conversions, activeInventoryUnit, inventoryUnitConversion]);

  // Init inventory unit edit state
  const startEditInventoryUnit = () => {
    if (inventoryUnitConversion) {
      setInventoryUnitName(inventoryUnitConversion.normalized_unit);
      setInventoryUnitQty(String(inventoryUnitConversion.quantity_per_pack));
    } else {
      setInventoryUnitName("");
      setInventoryUnitQty("");
    }
    setEditingInventoryUnit(true);
  };

  const handleSaveInventoryUnit = async () => {
    if (!inventoryUnitName.trim()) return toast.error("Enter inventory unit name");
    if (!inventoryUnitQty || isNaN(parseFloat(inventoryUnitQty)) || parseFloat(inventoryUnitQty) <= 0) {
      return toast.error("Enter a valid quantity");
    }
    if (!isMeasurementSet) return toast.error("Set measurement unit first");

    const qty = parseFloat(inventoryUnitQty);

    if (inventoryUnitConversion) {
      // Update existing
      const { error } = await supabase
        .from("product_pack_conversions")
        .update({
          normalized_unit: inventoryUnitName.trim(),
          base_unit: measurementUnit,
          quantity_per_pack: qty,
          updated_at: new Date().toISOString(),
        })
        .eq("id", inventoryUnitConversion.id);
      if (error) return toast.error("Failed to update: " + error.message);
      toast.success("Inventory unit updated");
    } else {
      // Insert new
      const { error } = await supabase.from("product_pack_conversions").insert({
        product_id: productId,
        normalized_unit: inventoryUnitName.trim(),
        base_unit: measurementUnit,
        quantity_per_pack: qty,
        supplier_id: null,
        notes: null,
      });
      if (error) return toast.error("Failed to add: " + error.message);
      toast.success("Inventory unit defined");
    }
    setEditingInventoryUnit(false);
    queryClient.invalidateQueries({ queryKey: ["pack_conversions", productId] });
  };

  const handleDeleteInventoryUnit = async () => {
    if (!inventoryUnitConversion) return;
    const { error } = await supabase.from("product_pack_conversions").delete().eq("id", inventoryUnitConversion.id);
    if (error) return toast.error("Failed to delete");
    toast.success("Inventory unit removed");
    setEditingInventoryUnit(false);
    queryClient.invalidateQueries({ queryKey: ["pack_conversions", productId] });
  };

  // --- Packaging conversion handlers ---
  const handleAddPackaging = async () => {
    if (!newUnit.trim() || !newQty) return toast.error("Fill in unit and quantity");
    const qty = parseFloat(newQty);
    if (isNaN(qty) || qty <= 0) return toast.error("Quantity must be positive");
    const convertsTo = newBaseUnit || activeInventoryUnit || measurementUnit;
    if (!convertsTo) return toast.error("Define inventory unit first");

    const { error } = await supabase.from("product_pack_conversions").insert({
      product_id: productId,
      normalized_unit: newUnit.trim(),
      base_unit: convertsTo,
      quantity_per_pack: qty,
      supplier_id: (newSupplierId && newSupplierId !== "none") ? newSupplierId : null,
      notes: newNotes.trim() || null,
    });
    if (error) return toast.error("Failed to add: " + error.message);
    toast.success("Packaging conversion added");
    setAdding(false);
    setNewUnit(""); setNewBaseUnit(""); setNewQty(""); setNewSupplierId(""); setNewNotes("");
    queryClient.invalidateQueries({ queryKey: ["pack_conversions", productId] });
  };

  const handleDeletePackaging = async (id: string) => {
    const { error } = await supabase.from("product_pack_conversions").delete().eq("id", id);
    if (error) return toast.error("Failed to delete");
    toast.success("Deleted");
    queryClient.invalidateQueries({ queryKey: ["pack_conversions", productId] });
  };

  const startEditPackaging = (c: PackConversion) => {
    setEditingId(c.id);
    setEditUnit(c.normalized_unit);
    setEditBaseUnitVal(c.base_unit);
    setEditQty(String(c.quantity_per_pack));
    setEditSupplierId(c.supplier_id || "");
    setEditNotes(c.notes || "");
  };

  const handleUpdatePackaging = async () => {
    if (!editingId || !editUnit.trim() || !editQty) return toast.error("Fill in all required fields");
    const qty = parseFloat(editQty);
    if (isNaN(qty) || qty <= 0) return toast.error("Quantity must be positive");
    const convertsTo = editBaseUnitVal || activeInventoryUnit || measurementUnit;

    const { error } = await supabase
      .from("product_pack_conversions")
      .update({
        normalized_unit: editUnit.trim(),
        base_unit: convertsTo,
        quantity_per_pack: qty,
        supplier_id: (editSupplierId && editSupplierId !== "none") ? editSupplierId : null,
        notes: editNotes.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", editingId);
    if (error) return toast.error("Failed to update: " + error.message);
    toast.success("Packaging conversion updated");
    setEditingId(null);
    queryClient.invalidateQueries({ queryKey: ["pack_conversions", productId] });
  };

  // Available "converts to" options for packaging
  const convertsToOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [];
    if (activeInventoryUnit) {
      opts.push({ value: activeInventoryUnit.toLowerCase(), label: `📦 ${activeInventoryUnit} (inventory unit)` });
    }
    STANDARD_UNITS.forEach(u => {
      opts.push({ value: u, label: `${u === "kg" || u === "g" ? "⚖️" : u === "liter" || u === "ml" ? "🧴" : "🔢"} ${u}` });
    });
    // Other packaging units for chaining
    packagingConversions.forEach(c => {
      if (!opts.find(o => o.value === c.normalized_unit.toLowerCase())) {
        opts.push({ value: c.normalized_unit.toLowerCase(), label: `📦 ${c.normalized_unit} (packaging)` });
      }
    });
    return opts;
  }, [activeInventoryUnit, packagingConversions]);

  const packagingForm = (
    vals: { unit: string; baseUnit: string; qty: string; supplierId: string; notes: string },
    setters: { setUnit: (v: string) => void; setBaseUnit: (v: string) => void; setQty: (v: string) => void; setSupplierId: (v: string) => void; setNotes: (v: string) => void },
    onSave: () => void,
    onCancel: () => void
  ) => {
    return (
      <Card className="border-primary/30">
        <CardContent className="p-3 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs">Pack Unit (supplier)</Label>
              <Input value={vals.unit} onChange={(e) => setters.setUnit(e.target.value)} placeholder="e.g. KRT, BOX, TRAY" className="h-8 text-sm" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Converts to</Label>
              <Select value={vals.baseUnit?.toLowerCase() || (activeInventoryUnit?.toLowerCase() || "none")} onValueChange={(v) => setters.setBaseUnit(v === "none" ? "" : v)}>
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue placeholder="Select unit" />
                </SelectTrigger>
                <SelectContent>
                  {convertsToOptions.map(o => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs">Quantity per pack</Label>
              <Input type="number" step="any" value={vals.qty} onChange={(e) => setters.setQty(e.target.value)} placeholder="e.g. 6" className="h-8 text-sm" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Supplier (optional)</Label>
              <Select value={vals.supplierId || "none"} onValueChange={setters.setSupplierId}>
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue placeholder="Any supplier" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Any supplier (global)</SelectItem>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Notes (optional)</Label>
            <Input value={vals.notes} onChange={(e) => setters.setNotes(e.target.value)} placeholder="e.g. 6 bottles per carton" className="h-8 text-sm" />
          </div>
          {vals.unit && vals.qty && parseFloat(vals.qty) > 0 && (() => {
            const target = vals.baseUnit || activeInventoryUnit || measurementUnit;
            if (!target) return null;
            const allConvs = [
              ...conversions.filter(c => c.normalized_unit.toLowerCase() !== vals.unit.toLowerCase()),
              { normalized_unit: vals.unit.trim(), base_unit: target, quantity_per_pack: parseFloat(vals.qty), supplier_id: null },
            ];
            const chainResult = resolveToBaseUnit(vals.unit.trim(), 1, allConvs);
            const directTarget = target;
            const isChained = chainResult.unit !== directTarget.toLowerCase();
            return (
              <div className="text-xs text-muted-foreground bg-muted/50 rounded p-2 space-y-0.5">
                <p>📐 1 <strong>{vals.unit}</strong> = {vals.qty} <strong>{directTarget}</strong></p>
                {isChained && (
                  <p>🔗 → 1 <strong>{vals.unit}</strong> = {chainResult.qty.toFixed(2)} <strong>{chainResult.unit}</strong> (full chain)</p>
                )}
              </div>
            );
          })()}
          <div className="flex gap-2 justify-end">
            <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
            <Button size="sm" onClick={onSave}>Save</Button>
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-5">
      {/* LAYER 1: Measurement Unit */}
      <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
        <Label className="text-sm font-semibold">① Measurement Unit</Label>
        <p className="text-xs text-muted-foreground">Used for recipes & consumption (kg, g, liter, ml, pcs).</p>
        <Select value={measurementUnit || "none"} onValueChange={(v) => onBaseUnitChange(v === "none" ? "" : v)}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Select unit" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Not set</SelectItem>
            <SelectItem value="kg">⚖️ kg (kilograms)</SelectItem>
            <SelectItem value="g">⚖️ g (grams)</SelectItem>
            <SelectItem value="liter">🧴 liter</SelectItem>
            <SelectItem value="ml">🧴 ml (milliliters)</SelectItem>
            <SelectItem value="pcs">🔢 pcs (pieces)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* LAYER 2: Inventory Unit (smallest operational unit) */}
      <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <Label className="text-sm font-semibold">② Inventory Unit</Label>
            <p className="text-xs text-muted-foreground">The smallest unit you buy/count (bottle, bag, piece).</p>
          </div>
          {!editingInventoryUnit && (
            <Button variant="outline" size="sm" onClick={startEditInventoryUnit}>
              {activeInventoryUnit ? <Pencil className="h-3 w-3 mr-1" /> : <Plus className="h-3 w-3 mr-1" />}
              {activeInventoryUnit ? "Edit" : "Define"}
            </Button>
          )}
        </div>

        {activeInventoryUnit && !editingInventoryUnit && (
          <div className="flex items-center gap-2 p-2 rounded-md border bg-card">
            <Badge variant="default" className="text-sm">{activeInventoryUnit}</Badge>
            <span className="text-sm text-muted-foreground">
              = {inventoryUnitConversion?.quantity_per_pack} {inventoryUnitConversion?.base_unit}
            </span>
          </div>
        )}

        {!activeInventoryUnit && !editingInventoryUnit && (
          <p className="text-xs text-muted-foreground italic">
            Not defined — inventory will be stored directly in {measurementUnit || "measurement unit"}.
          </p>
        )}

        {editingInventoryUnit && (
          <Card className="border-primary/30">
            <CardContent className="p-3 space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Unit name</Label>
                  <Input value={inventoryUnitName} onChange={(e) => setInventoryUnitName(e.target.value)} placeholder="e.g. bottle, bag" className="h-8 text-sm" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">= Quantity</Label>
                  <Input type="number" step="any" value={inventoryUnitQty} onChange={(e) => setInventoryUnitQty(e.target.value)} placeholder="e.g. 0.75" className="h-8 text-sm" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Measurement</Label>
                  <div className="h-8 flex items-center text-sm font-medium px-2 rounded-md border bg-muted">
                    {measurementUnit || "—"}
                  </div>
                </div>
              </div>
              {inventoryUnitName && inventoryUnitQty && (
                <div className="text-xs text-muted-foreground bg-muted/50 rounded p-2">
                  📐 1 <strong>{inventoryUnitName}</strong> = {inventoryUnitQty} <strong>{measurementUnit}</strong>
                </div>
              )}
              <div className="flex gap-2 justify-end">
                {inventoryUnitConversion && (
                  <Button variant="destructive" size="sm" onClick={handleDeleteInventoryUnit}>
                    <Trash2 className="h-3 w-3 mr-1" />Delete
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => setEditingInventoryUnit(false)}>Cancel</Button>
                <Button size="sm" onClick={handleSaveInventoryUnit} disabled={!isMeasurementSet}>Save</Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <Separator />

      {/* LAYER 3: Packaging Conversions */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <Label className="text-sm font-semibold">③ Supplier Packaging</Label>
            <p className="text-xs text-muted-foreground">
              Bulk packaging that converts to {activeInventoryUnit || measurementUnit || "base unit"}.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => { setAdding(!adding); setEditingId(null); }}>
            <Plus className="h-3 w-3 mr-1" />Add
          </Button>
        </div>

        {adding && packagingForm(
          { unit: newUnit, baseUnit: newBaseUnit || (activeInventoryUnit?.toLowerCase() || ""), qty: newQty, supplierId: newSupplierId, notes: newNotes },
          { setUnit: setNewUnit, setBaseUnit: setNewBaseUnit, setQty: setNewQty, setSupplierId: setNewSupplierId, setNotes: setNewNotes },
          handleAddPackaging,
          () => setAdding(false)
        )}

        {isLoading ? (
          <p className="text-xs text-muted-foreground">Loading...</p>
        ) : packagingConversions.length === 0 && !adding ? (
          <div className="text-center py-4 text-muted-foreground text-sm">
            <BoxIcon className="h-6 w-6 mx-auto mb-1 opacity-40" />
            No supplier packaging defined yet.
          </div>
        ) : (
          <div className="space-y-2">
            {packagingConversions.map((c) =>
              editingId === c.id ? (
                <div key={c.id}>
                  {packagingForm(
                    { unit: editUnit, baseUnit: editBaseUnitVal, qty: editQty, supplierId: editSupplierId, notes: editNotes },
                    { setUnit: setEditUnit, setBaseUnit: setEditBaseUnitVal, setQty: setEditQty, setSupplierId: setEditSupplierId, setNotes: setEditNotes },
                    handleUpdatePackaging,
                    () => setEditingId(null)
                  )}
                </div>
              ) : (
                <div
                  key={c.id}
                  className="flex items-center justify-between p-2.5 rounded-lg border bg-card text-sm cursor-pointer hover:border-primary/40 transition-colors"
                  onClick={() => { startEditPackaging(c); setAdding(false); }}
                >
                  <div className="space-y-0.5">
                    <div className="font-medium">
                      1 <Badge variant="outline" className="mx-1">{c.normalized_unit}</Badge>
                      = {c.quantity_per_pack} <Badge variant="secondary" className="mx-1">{c.base_unit}</Badge>
                    </div>
                    {(() => {
                      const chainResult = resolveToBaseUnit(c.normalized_unit, 1, conversions);
                      const isChained = chainResult.unit !== c.base_unit.toLowerCase();
                      return isChained ? (
                        <p className="text-xs text-muted-foreground">
                          🔗 = {chainResult.qty.toFixed(2)} {chainResult.unit} (full chain)
                        </p>
                      ) : null;
                    })()}
                    <div className="flex gap-2 text-xs text-muted-foreground">
                      {c.suppliers?.name && <span>📦 {c.suppliers.name}</span>}
                      {c.notes && <span>· {c.notes}</span>}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); startEditPackaging(c); setAdding(false); }}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={(e) => { e.stopPropagation(); handleDeletePackaging(c.id); }}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )
            )}
          </div>
        )}
      </div>

      {/* Setup Complete Button */}
      <Separator />
      <div className="rounded-lg border p-3 space-y-2" style={{ borderColor: setupComplete ? 'hsl(var(--primary))' : undefined, backgroundColor: setupComplete ? 'hsl(var(--primary) / 0.05)' : undefined }}>
        {setupComplete ? (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium" style={{ color: 'hsl(142 71% 45%)' }}>
              <CheckCircle2 className="h-5 w-5" />
              Product setup is complete ✅
            </div>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm">Undo</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Mark as incomplete?</AlertDialogTitle>
                  <AlertDialogDescription>This will flag the product as needing setup again.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => onSetupComplete(false)}>Yes, mark incomplete</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <div className="text-sm text-muted-foreground">
              When all packaging & units are configured, mark this product as ready.
            </div>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white">
                  <ShieldCheck className="h-4 w-4 mr-1" />
                  All Set
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Confirm product setup complete?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Are you sure all measurement units, inventory units, and packaging conversions are correctly configured for this product?
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => onSetupComplete(true)} className="bg-green-600 hover:bg-green-700">
                    Yes, all set!
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        )}
      </div>
    </div>
  );
}
function AliasesPanel({ productId, productName }: { productId: string; productName: string }) {
  const queryClient = useQueryClient();
  const { data: aliases = [], isLoading } = useProductAliases(productId);
  const { data: suppliers = [] } = useSuppliers();
  const [adding, setAdding] = useState(false);
  const [newAlias, setNewAlias] = useState("");
  const [newSupplierId, setNewSupplierId] = useState("");

  const handleAdd = async () => {
    if (!newAlias.trim()) return toast.error("Enter an alias name");
    const { error } = await supabase.from("product_aliases").insert({
      product_id: productId,
      alias_name: newAlias.trim(),
      alias_type: "manual",
      is_verified: true,
      supplier_id: newSupplierId || null,
    });
    if (error) return toast.error("Failed to add: " + error.message);
    toast.success("Alias added");
    setAdding(false);
    setNewAlias("");
    setNewSupplierId("");
    queryClient.invalidateQueries({ queryKey: ["product_aliases", productId] });
    queryClient.invalidateQueries({ queryKey: ["products_with_details"] });
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from("product_aliases").delete().eq("id", id);
    if (error) return toast.error("Failed to delete");
    toast.success("Alias removed");
    queryClient.invalidateQueries({ queryKey: ["product_aliases", productId] });
    queryClient.invalidateQueries({ queryKey: ["products_with_details"] });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          All names this product is known by on invoices and orders.
        </p>
        <Button variant="outline" size="sm" onClick={() => setAdding(!adding)}>
          <Plus className="h-3 w-3 mr-1" />
          Add
        </Button>
      </div>

      {adding && (
        <Card className="border-primary/30">
          <CardContent className="p-3 space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Alias Name</Label>
              <Input
                value={newAlias}
                onChange={(e) => setNewAlias(e.target.value)}
                placeholder="e.g. Torsk filet IQF, Cod Fillet Frozen..."
                className="h-8 text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Supplier (optional)</Label>
              <Select value={newSupplierId} onValueChange={setNewSupplierId}>
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue placeholder="Any supplier" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Any supplier (global)</SelectItem>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>Cancel</Button>
              <Button size="sm" onClick={handleAdd}>Save</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading...</p>
      ) : aliases.length === 0 && !adding ? (
        <div className="text-center py-6 text-muted-foreground text-sm">
          <Link2 className="h-8 w-8 mx-auto mb-2 opacity-40" />
          No aliases yet. They are auto-learned from confirmed invoices.
        </div>
      ) : (
        <div className="space-y-2">
          {aliases.map((a: any) => (
            <div key={a.id} className="flex items-center justify-between p-2.5 rounded-lg border bg-card text-sm">
              <div className="space-y-0.5">
                <div className="font-medium">{a.alias_name}</div>
                <div className="flex gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline" className="text-[10px]">{a.alias_type}</Badge>
                  {a.suppliers?.name && <span>📦 {a.suppliers.name}</span>}
                  {a.is_verified ? <span>✅ Verified</span> : <span>⏳ Pending</span>}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-destructive hover:text-destructive"
                onClick={() => handleDelete(a.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProductManager({ scopedLocationName, initialProductId }: { scopedLocationName?: string; initialProductId?: string } = {}) {
  const queryClient = useQueryClient();
  const { data: products = [], isLoading } = useProductsWithDetails(scopedLocationName);
  const [search, setSearch] = useState("");
  const [editProduct, setEditProduct] = useState<ProductWithDetails | null>(null);
  const [viewAliasProduct, setViewAliasProduct] = useState<string | null>(null);
  const { data: aliases = [] } = useProductAliases(viewAliasProduct);
  const [editName, setEditName] = useState("");
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editBaseUnit, setEditBaseUnit] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editStorageType, setEditStorageType] = useState("");
  const [editSupplierCode, setEditSupplierCode] = useState("");
  const [uploading, setUploading] = useState(false);
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [showSetupOnly, setShowSetupOnly] = useState(false);
  const [showUnmapped, setShowUnmapped] = useState(false);
  const [merging, setMerging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [autoOpenDone, setAutoOpenDone] = useState(false);
  const [ledgerProduct, setLedgerProduct] = useState<{ id: string; name: string } | null>(null);
  const [bulkSetupMode, setBulkSetupMode] = useState(false);
  const [bulkSetupIndex, setBulkSetupIndex] = useState(0);

  // Setup queue: all active products needing setup, sorted by name
  const setupQueue = useMemo(() => 
    products.filter(p => p.is_active && !p.setup_complete).sort((a, b) => a.name.localeCompare(b.name)),
    [products]
  );

  // Auto-open product edit when navigated from ledger
  useEffect(() => {
    if (initialProductId && products.length > 0 && !autoOpenDone) {
      const target = products.find((p) => p.id === initialProductId);
      if (target) {
        setEditProduct(target);
        setEditName(target.name);
        setEditDisplayName(target.display_name || "");
        setEditBaseUnit(target.base_unit || "");
        setEditCategory(target.category || "");
        setEditStorageType(target.storage_type || "");
        setEditSupplierCode(target.supplier_code || "");
        setAutoOpenDone(true);
      }
    }
  }, [initialProductId, products, autoOpenDone]);

  const handleMerge = async (keeperId: string, loserId: string) => {
    setMerging(true);
    try {
      const { data, error } = await supabase.rpc("merge_products", {
        _keeper_id: keeperId,
        _loser_id: loserId,
      });
      if (error) throw error;
      toast.success("Products merged successfully!");
      queryClient.invalidateQueries({ queryKey: ["products_with_details"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
    } catch (err: any) {
      toast.error("Merge failed: " + err.message);
    } finally {
      setMerging(false);
    }
  };

  // Duplicate finder: products with significant word overlap
  const duplicatePairs = useMemo(() => {
    if (!showDuplicates || products.length === 0) return [];
    const getWords = (s: string) =>
      new Set(s.toLowerCase().replace(/[^a-zæøå0-9\s]/gi, " ").split(/\s+/).filter((w) => w.length > 3));
    const pairs: Array<{ a: ProductWithDetails; b: ProductWithDetails; overlap: number }> = [];
    for (let i = 0; i < products.length; i++) {
      const wordsA = getWords(products[i].name);
      if (wordsA.size === 0) continue;
      for (let j = i + 1; j < products.length; j++) {
        const wordsB = getWords(products[j].name);
        if (wordsB.size === 0) continue;
        let shared = 0;
        wordsA.forEach((w) => { if (wordsB.has(w)) shared++; });
        const ratio = shared / Math.min(wordsA.size, wordsB.size);
        if (ratio >= 0.5 && shared >= 1) {
          pairs.push({ a: products[i], b: products[j], overlap: Math.round(ratio * 100) });
        }
      }
    }
    return pairs.sort((a, b) => b.overlap - a.overlap);
  }, [products, showDuplicates]);

  const filtered = products.filter(
    (p) => {
      if (!showHidden && !p.is_active) return false;
      if (showHidden && p.is_active) return false;
      if (showSetupOnly && p.setup_complete) return false;
      const q = search.toLowerCase();
      return p.name.toLowerCase().includes(q) ||
        (p.display_name || "").toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q) ||
        (p.supplier_code || "").toLowerCase().includes(q);
    }
  );

  const openEdit = (p: ProductWithDetails) => {
    setEditProduct(p);
    setEditName(p.name);
    setEditDisplayName(p.display_name || "");
    setEditBaseUnit(p.base_unit || "");
    setEditCategory(p.category || "");
    setEditStorageType(p.storage_type || "");
    setEditSupplierCode(p.supplier_code || "");
  };

  const openBulkSetupAt = (index: number) => {
    const queue = products.filter(p => p.is_active && !p.setup_complete).sort((a, b) => a.name.localeCompare(b.name));
    if (index < 0 || index >= queue.length) return;
    setBulkSetupIndex(index);
    openEdit(queue[index]);
  };

  const startBulkSetup = () => {
    setBulkSetupMode(true);
    setBulkSetupIndex(0);
    openBulkSetupAt(0);
    setShowSetupOnly(true);
  };

  const bulkNext = () => {
    const nextIdx = bulkSetupIndex + 1;
    if (nextIdx >= setupQueue.length) {
      setBulkSetupMode(false);
      setEditProduct(null);
      toast.success("All products in queue reviewed! 🎉");
      return;
    }
    openBulkSetupAt(nextIdx);
  };

  const bulkPrev = () => {
    if (bulkSetupIndex > 0) openBulkSetupAt(bulkSetupIndex - 1);
  };

  const handleSave = async (closeDialog = true) => {
    if (!editProduct) return;
    const payload = {
      name: editName.trim(),
      display_name: editDisplayName.trim() || null,
      base_unit: (editBaseUnit && editBaseUnit !== "none") ? editBaseUnit.trim() : null,
      category: editCategory.trim() || null,
      storage_type: (editStorageType && editStorageType !== "none") ? editStorageType : null,
      supplier_code: editSupplierCode.trim() || null,
    };
    console.log("[ProductManager] Saving product", editProduct.id, payload);
    const { error } = await supabase
      .from("products")
      .update(payload as any)
      .eq("id", editProduct.id);
    if (error) {
      console.error("[ProductManager] Save error:", error);
      return toast.error("Failed to update product: " + error.message);
    }
    toast.success("Product updated");
    if (closeDialog) {
      setEditProduct(null);
    }
    queryClient.invalidateQueries({ queryKey: ["products_with_details"] });
    queryClient.invalidateQueries({ queryKey: ["products"] });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!editProduct || !e.target.files?.[0]) return;
    const file = e.target.files[0];
    if (!file.type.startsWith("image/")) return toast.error("Please select an image");
    if (file.size > 5 * 1024 * 1024) return toast.error("Max 5MB");

    setUploading(true);
    try {
      const ext = file.name.split(".").pop();
      const timestamp = Date.now();
      const path = `${editProduct.id}_${timestamp}.${ext}`;

      if (editProduct.image_url) {
        const oldPath = editProduct.image_url.split("/product-images/")[1];
        if (oldPath) await supabase.storage.from("product-images").remove([oldPath]);
      }

      const { error: uploadError } = await supabase.storage
        .from("product-images")
        .upload(path, file, { upsert: true });
      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from("product-images")
        .getPublicUrl(path);

      const { error: updateError } = await supabase
        .from("products")
        .update({ image_url: urlData.publicUrl })
        .eq("id", editProduct.id);
      if (updateError) throw updateError;

      setEditProduct({ ...editProduct, image_url: urlData.publicUrl });
      toast.success("Image uploaded");
      queryClient.invalidateQueries({ queryKey: ["products_with_details"] });
    } catch (err: any) {
      toast.error("Upload failed: " + err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleToggleActive = async (p: ProductWithDetails) => {
    const { error } = await supabase
      .from("products")
      .update({ is_active: !p.is_active })
      .eq("id", p.id);
    if (error) return toast.error("Failed to update");
    toast.success(p.is_active ? "Product deactivated" : "Product activated");
    queryClient.invalidateQueries({ queryKey: ["products_with_details"] });
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Package className="h-5 w-5" />
            Product Master
            <Badge variant="secondary">{products.length} products</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Review and manage your internal product database. Edit display names, upload images, and manage supplier aliases.
          </p>

          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search products..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <Button
              variant={showSetupOnly ? "default" : "outline"}
              size="sm"
              onClick={() => { setShowSetupOnly(!showSetupOnly); setShowHidden(false); }}
              className="shrink-0"
            >
              <AlertTriangle className="h-4 w-4 mr-1" />
              Setup ({products.filter(p => p.is_active && !p.setup_complete).length})
            </Button>
            {showSetupOnly && setupQueue.length > 0 && (
              <Button
                variant="default"
                size="sm"
                onClick={startBulkSetup}
                className="shrink-0"
              >
                <Zap className="h-4 w-4 mr-1" />
                Bulk Setup
              </Button>
            )}
            <Button
              variant={showHidden ? "default" : "outline"}
              size="sm"
              onClick={() => { setShowHidden(!showHidden); setShowSetupOnly(false); }}
              className="shrink-0"
            >
              <EyeOff className="h-4 w-4 mr-1" />
              Hidden ({products.filter(p => !p.is_active).length})
            </Button>
            <Button
              variant={showDuplicates ? "default" : "outline"}
              size="sm"
              onClick={() => { setShowDuplicates(!showDuplicates); setShowUnmapped(false); }}
              className="shrink-0"
            >
              <GitMerge className="h-4 w-4 mr-1" />
              Duplicates
            </Button>
            <Button
              variant={showUnmapped ? "default" : "outline"}
              size="sm"
              onClick={() => { setShowUnmapped(!showUnmapped); setShowDuplicates(false); }}
              className="shrink-0"
            >
              <Inbox className="h-4 w-4 mr-1" />
              Unmapped
            </Button>
          </div>

          {/* Duplicate finder results */}
          {showDuplicates && (
            <Card className="border-primary/30">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-primary" />
                  <p className="text-sm font-semibold">
                    {duplicatePairs.length} potential duplicate{duplicatePairs.length !== 1 ? "s" : ""} found
                  </p>
                </div>
                {duplicatePairs.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No duplicate products detected. 🎉</p>
                ) : (
                  <div className="space-y-2 max-h-[300px] overflow-auto">
                    {duplicatePairs.map(({ a, b, overlap }, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-sm bg-background/80 rounded-md p-2 border">
                        <div className="flex-1 space-y-0.5">
                          <p className="font-medium">{a.display_name || a.name}</p>
                          <p className="text-xs text-muted-foreground">{a.name}</p>
                          <p className="text-muted-foreground">↔</p>
                          <p className="font-medium">{b.display_name || b.name}</p>
                          <p className="text-xs text-muted-foreground">{b.name}</p>
                          <p className="text-xs text-muted-foreground">{overlap}% word overlap</p>
                        </div>
                        <div className="flex flex-col gap-1">
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button size="sm" variant="default" disabled={merging}>
                                <GitMerge className="h-3 w-3 mr-1" />
                                Keep A
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Merge products?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Keep <strong>"{a.display_name || a.name}"</strong> and merge all data from "{b.display_name || b.name}" into it. The duplicate will be deactivated. This cannot be undone.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleMerge(a.id, b.id)}>
                                  Merge
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button size="sm" variant="outline" disabled={merging}>
                                <GitMerge className="h-3 w-3 mr-1" />
                                Keep B
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Merge products?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Keep <strong>"{b.display_name || b.name}"</strong> and merge all data from "{a.display_name || a.name}" into it. The duplicate will be deactivated. This cannot be undone.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleMerge(b.id, a.id)}>
                                  Merge
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Unmapped Items Panel */}
          {showUnmapped && <UnmappedItemsPanel />}

          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : (
            <div className="rounded-md border max-h-[600px] overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">Image</TableHead>
                    <TableHead>Supplier #</TableHead>
                    <TableHead>Internal Name</TableHead>
                    <TableHead>Display Name</TableHead>
                    <TableHead>Base Unit</TableHead>
                    <TableHead className="hidden md:table-cell">Category</TableHead>
                    <TableHead className="hidden lg:table-cell text-center">Aliases</TableHead>
                    <TableHead className="hidden lg:table-cell text-center">Invoice Lines</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-12">Edit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} className="text-center text-muted-foreground py-8">
                        No products found. Products are created from invoice imports.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filtered.map((p) => (
                      <TableRow key={p.id} className={!p.is_active ? "opacity-50" : ""}>
                        <TableCell>
                          {p.image_url ? (
                            <img
                              src={p.image_url}
                              alt={p.display_name || p.name}
                              className="w-10 h-10 rounded-md object-cover border"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-md bg-muted flex items-center justify-center">
                              <Image className="h-4 w-4 text-muted-foreground" />
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          {p.supplier_code ? (
                            <span className="font-mono text-xs">{p.supplier_code}</span>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="font-medium">{p.name}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {p.display_name || <span className="italic text-xs">Same as internal</span>}
                        </TableCell>
                        <TableCell>
                          {p.base_unit ? (
                            <Badge variant="outline">{p.base_unit}</Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          {p.category ? (
                            <Badge variant="secondary">{p.category}</Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="hidden lg:table-cell text-center">
                          {p.alias_count > 0 ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 px-2"
                              onClick={() => setViewAliasProduct(p.id)}
                            >
                              <Link2 className="h-3 w-3 mr-1" />
                              {p.alias_count}
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">0</span>
                          )}
                        </TableCell>
                        <TableCell className="hidden lg:table-cell text-center">
                          <span className="text-sm">{p.invoice_line_count}</span>
                        </TableCell>
                        <TableCell>
                          {p.setup_complete ? (
                            <Badge
                              className="cursor-pointer text-xs bg-green-600 hover:bg-green-700 text-white border-green-600"
                              onClick={() => handleToggleActive(p)}
                            >
                              <CheckCircle2 className="h-3 w-3 mr-1" />
                              Ready
                            </Badge>
                          ) : (
                            <Badge
                              className="cursor-pointer text-xs bg-orange-500 hover:bg-orange-600 text-white border-orange-500"
                              onClick={() => openEdit(p)}
                            >
                              Setup
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-0.5">
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => setLedgerProduct({ id: p.id, name: p.display_name || p.name })}
                              title="View stock ledger"
                              className="text-muted-foreground"
                            >
                              <BarChart3 className="h-4 w-4" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => handleToggleActive(p)}
                              title={p.is_active ? "Hide from stock count" : "Show in stock count"}
                              className={!p.is_active ? "text-destructive" : "text-muted-foreground"}
                            >
                              {p.is_active ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                            </Button>
                            <Button size="icon" variant="ghost" onClick={() => openEdit(p)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit Product Dialog */}
      <Dialog open={!!editProduct} onOpenChange={(open) => { if (!open) { setEditProduct(null); setBulkSetupMode(false); } }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Package className="h-4 w-4" />
              {editProduct?.display_name || editProduct?.name}
            </DialogTitle>
            {bulkSetupMode && (
              <div className="flex items-center justify-between mt-1">
                <p className="text-sm text-muted-foreground">
                  Product {bulkSetupIndex + 1} of {setupQueue.length}
                </p>
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="sm" onClick={bulkPrev} disabled={bulkSetupIndex === 0}>
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button variant="outline" size="sm" onClick={bulkNext}>
                    {bulkSetupIndex >= setupQueue.length - 1 ? "Done" : "Skip"}
                    <ChevronRight className="h-4 w-4 ml-1" />
                  </Button>
                </div>
              </div>
            )}
          </DialogHeader>

          <Tabs defaultValue="details" className="w-full">
            <TabsList className="w-full">
              <TabsTrigger value="details" className="flex-1">Details</TabsTrigger>
              <TabsTrigger value="aliases" className="flex-1">
                <Link2 className="h-3.5 w-3.5 mr-1" />
                Aliases
              </TabsTrigger>
              <TabsTrigger value="packaging" className="flex-1">
                <BoxIcon className="h-3.5 w-3.5 mr-1" />
                Packaging
              </TabsTrigger>
              <TabsTrigger value="merge" className="flex-1">
                <GitMerge className="h-3.5 w-3.5 mr-1" />
                Merge
              </TabsTrigger>
            </TabsList>

            <TabsContent value="details" className="space-y-4 mt-4">
              {/* Image Upload */}
              <div className="flex flex-col items-center gap-3">
                {editProduct?.image_url ? (
                  <img
                    src={editProduct.image_url}
                    alt="Product"
                    className="w-28 h-28 rounded-xl object-cover border-2 border-border shadow-md"
                  />
                ) : (
                  <div className="w-28 h-28 rounded-xl bg-muted flex items-center justify-center border-2 border-dashed border-border">
                    <Image className="h-8 w-8 text-muted-foreground" />
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleImageUpload}
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                >
                  <Upload className="h-4 w-4 mr-1" />
                  {uploading ? "Uploading..." : "Upload Image"}
                </Button>
              </div>

              <div className="space-y-2">
                <Label>Internal Name</Label>
                <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Display Name (shown to employees)</Label>
                <Input
                  value={editDisplayName}
                  onChange={(e) => setEditDisplayName(e.target.value)}
                  placeholder="Leave empty to use internal name"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Category</Label>
                  <Input
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    placeholder="e.g. Oils, Produce"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Storage Type</Label>
                  <Select value={editStorageType || "none"} onValueChange={(v) => setEditStorageType(v === "none" ? "" : v)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select storage type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not set</SelectItem>
                      <SelectItem value="fridge">🌡️ Fridge</SelectItem>
                      <SelectItem value="freezer">❄️ Freezer</SelectItem>
                      <SelectItem value="dry">📦 Dry Storage</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Supplier Product Code</Label>
                  <Input
                    value={editSupplierCode}
                    onChange={(e) => setEditSupplierCode(e.target.value)}
                    placeholder="e.g. 12345"
                  />
                </div>
              </div>

              <div className="flex justify-between gap-2 pt-2">
                <div>
                  {bulkSetupMode && (
                    <span className="text-xs text-muted-foreground">{bulkSetupIndex + 1}/{setupQueue.length}</span>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => { setEditProduct(null); setBulkSetupMode(false); }}>Cancel</Button>
                  {bulkSetupMode ? (
                    <Button onClick={async () => { await handleSave(false); bulkNext(); }}>
                      Save & Next <ChevronRight className="h-4 w-4 ml-1" />
                    </Button>
                  ) : (
                    <Button onClick={() => handleSave()}>Save Changes</Button>
                  )}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="aliases" className="mt-4">
              {editProduct && (
                <AliasesPanel
                  productId={editProduct.id}
                  productName={editProduct.name}
                />
              )}
              <div className="flex justify-between gap-2 pt-4">
                <div />
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => { setEditProduct(null); setBulkSetupMode(false); }}>Cancel</Button>
                  {bulkSetupMode ? (
                    <Button onClick={async () => { await handleSave(false); bulkNext(); }}>
                      Save & Next <ChevronRight className="h-4 w-4 ml-1" />
                    </Button>
                  ) : (
                    <Button onClick={() => handleSave()}>Save Changes</Button>
                  )}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="packaging" className="mt-4">
              {editProduct && (
                <PackConversionsPanel
                  productId={editProduct.id}
                  baseUnit={editBaseUnit || editProduct.base_unit}
                  onBaseUnitChange={setEditBaseUnit}
                  setupComplete={editProduct.setup_complete}
                  onSetupComplete={async (val) => {
                    if (!editProduct) return;
                    // Save ALL product details + setup_complete in a single update
                    const payload = {
                      name: editName.trim() || editProduct.name,
                      display_name: editDisplayName.trim() || null,
                      base_unit: (editBaseUnit && editBaseUnit !== "none") ? editBaseUnit.trim() : null,
                      category: editCategory.trim() || null,
                      storage_type: (editStorageType && editStorageType !== "none") ? editStorageType : null,
                      supplier_code: editSupplierCode.trim() || null,
                      setup_complete: val,
                    };
                    const { error } = await supabase
                      .from("products")
                      .update(payload as any)
                      .eq("id", editProduct.id);
                    if (error) return toast.error("Failed to update: " + error.message);
                    toast.success(val ? "Product saved & marked as fully set up! ✅" : "Product saved & marked as incomplete");
                    setEditProduct({ ...editProduct, ...payload, setup_complete: val });
                    queryClient.invalidateQueries({ queryKey: ["products_with_details"] });
                    queryClient.invalidateQueries({ queryKey: ["products"] });
                    // Auto-advance in bulk mode
                    if (bulkSetupMode && val) {
                      setTimeout(() => bulkNext(), 300);
                    }
                  }}
                />
              )}
              <div className="flex justify-between gap-2 pt-4">
                <div />
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => { setEditProduct(null); setBulkSetupMode(false); }}>Cancel</Button>
                  {bulkSetupMode ? (
                    <Button onClick={async () => { await handleSave(false); bulkNext(); }}>
                      Save & Next <ChevronRight className="h-4 w-4 ml-1" />
                    </Button>
                  ) : (
                    <Button onClick={() => handleSave()}>Save Changes</Button>
                  )}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="merge" className="mt-4">
              {editProduct && (
                <ProductMergePanel
                  currentProduct={editProduct}
                  onMerged={() => { setEditProduct(null); setBulkSetupMode(false); }}
                />
              )}
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      {/* View Aliases Dialog */}
      <Dialog open={!!viewAliasProduct} onOpenChange={(open) => !open && setViewAliasProduct(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Link2 className="h-4 w-4" />
              Supplier Aliases
            </DialogTitle>
          </DialogHeader>
          <div className="rounded-md border max-h-80 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Alias Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Verified</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {aliases.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted-foreground">
                      No aliases linked yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  aliases.map((a: any) => (
                    <TableRow key={a.id}>
                      <TableCell className="font-mono text-sm">{a.alias_name}</TableCell>
                      <TableCell><Badge variant="outline">{a.alias_type}</Badge></TableCell>
                      <TableCell>{a.suppliers?.name || "Global"}</TableCell>
                      <TableCell>{a.is_verified ? "✅" : "⏳"}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>

      {/* Product Ledger Dialog */}
      {ledgerProduct && (
        <ProductLedgerDialog
          open={!!ledgerProduct}
          onOpenChange={(open) => !open && setLedgerProduct(null)}
          productId={ledgerProduct.id}
          productName={ledgerProduct.name}
        />
      )}
    </div>
  );
}
