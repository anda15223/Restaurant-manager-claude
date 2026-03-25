import { useState, useRef, useMemo, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Package, Upload, Link2, BoxIcon, GitMerge, Image, Plus, Trash2, Pencil, CheckCircle2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { resolveToBaseUnit } from "@/lib/packConversions";
import { ProductMergePanel } from "./ProductMergePanel";

interface ProductSetupDialogProps {
  productId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ProductData {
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
}

function useProductById(productId: string | null) {
  return useQuery({
    queryKey: ["product_by_id", productId],
    queryFn: async () => {
      if (!productId) return null;
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .eq("id", productId)
        .maybeSingle();
      if (error) throw error;
      return data as ProductData | null;
    },
    enabled: !!productId,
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
      return data as any[];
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

// ─── Aliases Panel ───
function AliasesPanel({ productId }: { productId: string }) {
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
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from("product_aliases").delete().eq("id", id);
    if (error) return toast.error("Failed to delete");
    toast.success("Alias removed");
    queryClient.invalidateQueries({ queryKey: ["product_aliases", productId] });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">All names this product is known by on invoices.</p>
        <Button variant="outline" size="sm" onClick={() => setAdding(!adding)}>
          <Plus className="h-3 w-3 mr-1" />Add
        </Button>
      </div>
      {adding && (
        <Card className="border-primary/30">
          <CardContent className="p-3 space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Alias Name</Label>
              <Input value={newAlias} onChange={(e) => setNewAlias(e.target.value)} placeholder="e.g. Torsk filet IQF" className="h-8 text-sm" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Supplier (optional)</Label>
              <Select value={newSupplierId} onValueChange={setNewSupplierId}>
                <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="Any supplier" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Any supplier (global)</SelectItem>
                  {suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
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
          No aliases yet.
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
              <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => handleDelete(a.id)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Packaging Panel (simplified) ───
function PackagingPanel({ productId, baseUnit, onBaseUnitChange, setupComplete, onSetupComplete }: {
  productId: string;
  baseUnit: string | null;
  onBaseUnitChange: (unit: string) => void;
  setupComplete: boolean;
  onSetupComplete: (val: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { data: conversions = [], isLoading } = usePackConversions(productId);
  const { data: suppliers = [] } = useSuppliers();
  const [adding, setAdding] = useState(false);
  const [editingInventoryUnit, setEditingInventoryUnit] = useState(false);
  const [inventoryUnitName, setInventoryUnitName] = useState("");
  const [inventoryUnitQty, setInventoryUnitQty] = useState("");
  const [newUnit, setNewUnit] = useState("");
  const [newBaseUnit, setNewBaseUnit] = useState("");
  const [newQty, setNewQty] = useState("");
  const [newSupplierId, setNewSupplierId] = useState("");

  const measurementUnit = baseUnit?.toLowerCase() || "";
  const STANDARD_UNITS = ["kg", "g", "liter", "ml", "pcs"];
  const isMeasurementSet = STANDARD_UNITS.includes(measurementUnit);

  const inventoryUnitConversion = useMemo(() => {
    return conversions.find((c: any) => STANDARD_UNITS.includes(c.base_unit.toLowerCase()));
  }, [conversions]);

  const activeInventoryUnit = inventoryUnitConversion?.normalized_unit || null;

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
    if (!inventoryUnitQty || isNaN(parseFloat(inventoryUnitQty)) || parseFloat(inventoryUnitQty) <= 0) return toast.error("Enter a valid quantity");
    if (!isMeasurementSet) return toast.error("Set measurement unit first");
    const qty = parseFloat(inventoryUnitQty);
    if (inventoryUnitConversion) {
      const { error } = await supabase.from("product_pack_conversions").update({
        normalized_unit: inventoryUnitName.trim(),
        base_unit: measurementUnit,
        quantity_per_pack: qty,
        updated_at: new Date().toISOString(),
      }).eq("id", inventoryUnitConversion.id);
      if (error) return toast.error("Failed to update: " + error.message);
      toast.success("Inventory unit updated");
    } else {
      const { error } = await supabase.from("product_pack_conversions").insert({
        product_id: productId,
        normalized_unit: inventoryUnitName.trim(),
        base_unit: measurementUnit,
        quantity_per_pack: qty,
      });
      if (error) return toast.error("Failed to add: " + error.message);
      toast.success("Inventory unit defined");
    }
    setEditingInventoryUnit(false);
    queryClient.invalidateQueries({ queryKey: ["pack_conversions", productId] });
  };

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
    });
    if (error) return toast.error("Failed to add: " + error.message);
    toast.success("Packaging conversion added");
    setAdding(false);
    setNewUnit(""); setNewBaseUnit(""); setNewQty(""); setNewSupplierId("");
    queryClient.invalidateQueries({ queryKey: ["pack_conversions", productId] });
  };

  const handleDeleteConversion = async (id: string) => {
    const { error } = await supabase.from("product_pack_conversions").delete().eq("id", id);
    if (error) return toast.error("Failed to delete");
    toast.success("Deleted");
    queryClient.invalidateQueries({ queryKey: ["pack_conversions", productId] });
  };

  const convertsToOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [];
    if (activeInventoryUnit) opts.push({ value: activeInventoryUnit.toLowerCase(), label: `📦 ${activeInventoryUnit} (inventory unit)` });
    STANDARD_UNITS.forEach(u => opts.push({ value: u, label: `${u === "kg" || u === "g" ? "⚖️" : u === "liter" || u === "ml" ? "🧴" : "🔢"} ${u}` }));
    return opts;
  }, [activeInventoryUnit]);

  return (
    <div className="space-y-4">
      {/* Measurement Unit */}
      <div className="space-y-2">
        <Label>Measurement Unit (base unit)</Label>
        <Select value={baseUnit || "none"} onValueChange={(v) => onBaseUnitChange(v === "none" ? "" : v)}>
          <SelectTrigger><SelectValue placeholder="Select base unit" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Not set</SelectItem>
            <SelectItem value="kg">⚖️ kg</SelectItem>
            <SelectItem value="g">⚖️ g</SelectItem>
            <SelectItem value="liter">🧴 liter</SelectItem>
            <SelectItem value="ml">🧴 ml</SelectItem>
            <SelectItem value="pcs">🔢 pcs</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Inventory Unit */}
      <div className="border rounded-lg p-3 space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-sm font-medium">Inventory Unit</Label>
          <Button variant="outline" size="sm" onClick={startEditInventoryUnit}>
            <Pencil className="h-3 w-3 mr-1" />{inventoryUnitConversion ? "Edit" : "Define"}
          </Button>
        </div>
        {inventoryUnitConversion && !editingInventoryUnit && (
          <p className="text-sm">1 <strong>{inventoryUnitConversion.normalized_unit}</strong> = {inventoryUnitConversion.quantity_per_pack} {inventoryUnitConversion.base_unit}</p>
        )}
        {editingInventoryUnit && (
          <div className="space-y-2">
            <Input value={inventoryUnitName} onChange={(e) => setInventoryUnitName(e.target.value)} placeholder="e.g. bottle, bag, piece" className="h-8 text-sm" />
            <div className="flex gap-2 items-center">
              <span className="text-sm">1 {inventoryUnitName || "unit"} =</span>
              <Input value={inventoryUnitQty} onChange={(e) => setInventoryUnitQty(e.target.value)} className="h-8 w-20 text-sm" type="number" />
              <span className="text-sm">{measurementUnit || "?"}</span>
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="ghost" size="sm" onClick={() => setEditingInventoryUnit(false)}>Cancel</Button>
              <Button size="sm" onClick={handleSaveInventoryUnit} disabled={!isMeasurementSet}>Save</Button>
            </div>
          </div>
        )}
      </div>

      {/* Pack Conversions */}
      <div className="border rounded-lg p-3 space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-sm font-medium">Packaging Conversions</Label>
          <Button variant="outline" size="sm" onClick={() => setAdding(!adding)}>
            <Plus className="h-3 w-3 mr-1" />Add
          </Button>
        </div>
        {adding && (
          <Card className="border-primary/30">
            <CardContent className="p-3 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Pack Unit</Label>
                  <Input value={newUnit} onChange={(e) => setNewUnit(e.target.value)} placeholder="e.g. KRT, BOX" className="h-8 text-sm" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Converts to</Label>
                  <Select value={newBaseUnit || "none"} onValueChange={(v) => setNewBaseUnit(v === "none" ? "" : v)}>
                    <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="Select" /></SelectTrigger>
                    <SelectContent>
                      {convertsToOptions.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Quantity per pack</Label>
                <Input value={newQty} onChange={(e) => setNewQty(e.target.value)} type="number" className="h-8 text-sm" />
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>Cancel</Button>
                <Button size="sm" onClick={handleAddPackaging}>Save</Button>
              </div>
            </CardContent>
          </Card>
        )}
        {conversions.filter((c: any) => c.id !== inventoryUnitConversion?.id).map((c: any) => (
          <div key={c.id} className="flex items-center justify-between p-2 rounded border bg-card text-sm">
            <span>1 <strong>{c.normalized_unit}</strong> = {c.quantity_per_pack} {c.base_unit}</span>
            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => handleDeleteConversion(c.id)}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
      </div>

      {/* Setup Complete Toggle */}
      <div className="pt-2 border-t">
        {setupComplete ? (
          <div className="flex items-center justify-between">
            <Badge className="bg-green-600 text-white"><CheckCircle2 className="h-3 w-3 mr-1" />Setup Complete</Badge>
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
            <p className="text-sm text-muted-foreground">Ready to mark as fully configured?</p>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="sm"><ShieldCheck className="h-4 w-4 mr-1" />All Set</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Confirm product setup complete?</AlertDialogTitle>
                  <AlertDialogDescription>This saves all details and marks the product as ready.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => onSetupComplete(true)}>Confirm</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Dialog ───
export function ProductSetupDialog({ productId, open, onOpenChange }: ProductSetupDialogProps) {
  const queryClient = useQueryClient();
  const { data: product, isLoading } = useProductById(productId);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [editName, setEditName] = useState("");
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editBaseUnit, setEditBaseUnit] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editStorageType, setEditStorageType] = useState("");
  const [editSupplierCode, setEditSupplierCode] = useState("");
  const [uploading, setUploading] = useState(false);
  const [localProduct, setLocalProduct] = useState<ProductData | null>(null);

  // Sync form state when product loads
  useEffect(() => {
    if (product && open) {
      setEditName(product.name);
      setEditDisplayName(product.display_name || "");
      setEditBaseUnit(product.base_unit || "");
      setEditCategory(product.category || "");
      setEditStorageType(product.storage_type || "");
      setEditSupplierCode(product.supplier_code || "");
      setLocalProduct(product);
    }
  }, [product, open]);

  const handleSave = async () => {
    if (!localProduct) return;
    const payload = {
      name: editName.trim(),
      display_name: editDisplayName.trim() || null,
      base_unit: (editBaseUnit && editBaseUnit !== "none") ? editBaseUnit.trim() : null,
      category: editCategory.trim() || null,
      storage_type: (editStorageType && editStorageType !== "none") ? editStorageType : null,
      supplier_code: editSupplierCode.trim() || null,
    };
    const { error } = await supabase.from("products").update(payload as any).eq("id", localProduct.id);
    if (error) return toast.error("Save failed: " + error.message);
    toast.success("Product updated");
    queryClient.invalidateQueries({ queryKey: ["product_by_id", productId] });
    queryClient.invalidateQueries({ queryKey: ["products_with_details"] });
    queryClient.invalidateQueries({ queryKey: ["products"] });
    queryClient.invalidateQueries({ queryKey: ["inventory_movements_dashboard"] });
    onOpenChange(false);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!localProduct || !e.target.files?.[0]) return;
    const file = e.target.files[0];
    if (!file.type.startsWith("image/")) return toast.error("Please select an image");
    setUploading(true);
    try {
      const ext = file.name.split(".").pop();
      const path = `${localProduct.id}_${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("product-images").upload(path, file, { upsert: true });
      if (uploadError) throw uploadError;
      const { data: urlData } = supabase.storage.from("product-images").getPublicUrl(path);
      await supabase.from("products").update({ image_url: urlData.publicUrl }).eq("id", localProduct.id);
      setLocalProduct({ ...localProduct, image_url: urlData.publicUrl });
      toast.success("Image uploaded");
      queryClient.invalidateQueries({ queryKey: ["product_by_id", productId] });
    } catch (err: any) {
      toast.error("Upload failed: " + err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSetupComplete = async (val: boolean) => {
    if (!localProduct) return;
    const payload = {
      name: editName.trim() || localProduct.name,
      display_name: editDisplayName.trim() || null,
      base_unit: (editBaseUnit && editBaseUnit !== "none") ? editBaseUnit.trim() : null,
      category: editCategory.trim() || null,
      storage_type: (editStorageType && editStorageType !== "none") ? editStorageType : null,
      supplier_code: editSupplierCode.trim() || null,
      setup_complete: val,
    };
    const { error } = await supabase.from("products").update(payload as any).eq("id", localProduct.id);
    if (error) return toast.error("Failed: " + error.message);
    toast.success(val ? "Product marked as set up! ✅" : "Product marked as incomplete");
    setLocalProduct({ ...localProduct, ...payload, setup_complete: val });
    queryClient.invalidateQueries({ queryKey: ["product_by_id", productId] });
    queryClient.invalidateQueries({ queryKey: ["products_with_details"] });
    queryClient.invalidateQueries({ queryKey: ["products"] });
    queryClient.invalidateQueries({ queryKey: ["inventory_movements_dashboard"] });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="h-4 w-4" />
            {localProduct?.display_name || localProduct?.name || "Product Setup"}
          </DialogTitle>
        </DialogHeader>

        {isLoading || !localProduct ? (
          <p className="text-sm text-muted-foreground py-4">Loading...</p>
        ) : (
          <Tabs defaultValue="details" className="w-full">
            <TabsList className="w-full">
              <TabsTrigger value="details" className="flex-1">Details</TabsTrigger>
              <TabsTrigger value="aliases" className="flex-1">
                <Link2 className="h-3.5 w-3.5 mr-1" />Aliases
              </TabsTrigger>
              <TabsTrigger value="packaging" className="flex-1">
                <BoxIcon className="h-3.5 w-3.5 mr-1" />Packaging
              </TabsTrigger>
              <TabsTrigger value="merge" className="flex-1">
                <GitMerge className="h-3.5 w-3.5 mr-1" />Merge
              </TabsTrigger>
            </TabsList>

            <TabsContent value="details" className="space-y-4 mt-4">
              {/* Image */}
              <div className="flex flex-col items-center gap-3">
                {localProduct.image_url ? (
                  <img src={localProduct.image_url} alt="Product" className="w-28 h-28 rounded-xl object-cover border-2 border-border shadow-md" />
                ) : (
                  <div className="w-28 h-28 rounded-xl bg-muted flex items-center justify-center border-2 border-dashed border-border">
                    <Image className="h-8 w-8 text-muted-foreground" />
                  </div>
                )}
                <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                  <Upload className="h-4 w-4 mr-1" />{uploading ? "Uploading..." : "Upload Image"}
                </Button>
              </div>

              <div className="space-y-2">
                <Label>Internal Name</Label>
                <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Display Name (shown to employees)</Label>
                <Input value={editDisplayName} onChange={(e) => setEditDisplayName(e.target.value)} placeholder="Leave empty to use internal name" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Category</Label>
                  <Input value={editCategory} onChange={(e) => setEditCategory(e.target.value)} placeholder="e.g. Oils, Produce" />
                </div>
                <div className="space-y-2">
                  <Label>Storage Type</Label>
                  <Select value={editStorageType || "none"} onValueChange={(v) => setEditStorageType(v === "none" ? "" : v)}>
                    <SelectTrigger><SelectValue placeholder="Select storage type" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not set</SelectItem>
                      <SelectItem value="fridge">🌡️ Fridge</SelectItem>
                      <SelectItem value="freezer">❄️ Freezer</SelectItem>
                      <SelectItem value="dry">📦 Dry Storage</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Supplier Product Code</Label>
                <Input value={editSupplierCode} onChange={(e) => setEditSupplierCode(e.target.value)} placeholder="e.g. 12345" />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                <Button onClick={handleSave}>Save Changes</Button>
              </div>
            </TabsContent>

            <TabsContent value="aliases" className="mt-4">
              <AliasesPanel productId={localProduct.id} />
              <div className="flex justify-end gap-2 pt-4">
                <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                <Button onClick={handleSave}>Save Changes</Button>
              </div>
            </TabsContent>

            <TabsContent value="packaging" className="mt-4">
              <PackagingPanel
                productId={localProduct.id}
                baseUnit={editBaseUnit || localProduct.base_unit}
                onBaseUnitChange={setEditBaseUnit}
                setupComplete={localProduct.setup_complete}
                onSetupComplete={handleSetupComplete}
              />
              <div className="flex justify-end gap-2 pt-4">
                <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                <Button onClick={handleSave}>Save Changes</Button>
              </div>
            </TabsContent>

            <TabsContent value="merge" className="mt-4">
              <ProductMergePanel
                currentProduct={{
                  id: localProduct.id,
                  name: localProduct.name,
                  display_name: localProduct.display_name,
                  supplier_code: localProduct.supplier_code,
                  base_unit: localProduct.base_unit,
                  is_active: localProduct.is_active ?? true,
                }}
                onMerged={() => { queryClient.invalidateQueries(); onOpenChange(false); }}
              />
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
