import { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, Package, Link2, Plus, ArrowRight, DollarSign, Hash } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ProductCombobox } from "./ProductCombobox";

interface UnmappedLine {
  description: string;
  supplier_id: string;
  supplier_name: string;
  normalized_unit: string | null;
  avg_unit_cost: number | null;
  total_spend: number;
  line_count: number;
  line_ids: string[];
  latest_date: string;
  raw_product_name: string | null;
}

interface Product {
  id: string;
  name: string;
  display_name: string | null;
  is_active: boolean;
  category: string | null;
  base_unit: string | null;
}

function useUnmappedItems() {
  return useQuery({
    queryKey: ["unmapped_purchase_lines"],
    queryFn: async () => {
      // Get all purchase_line_items with null final_product_id
      const { data: lines, error } = await supabase
        .from("purchase_line_items")
        .select("id, description, raw_product_name, normalized_unit, normalized_unit_cost, total_price, purchase_id, purchases!inner(supplier_id, invoice_date, suppliers(name))")
        .is("final_product_id", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      if (!lines || lines.length === 0) return [];

      // Group by normalized description + supplier
      const groups = new Map<string, UnmappedLine>();
      for (const line of lines as any[]) {
        const desc = (line.description || "").trim().toLowerCase();
        const supplierId = line.purchases?.supplier_id || "";
        const supplierName = line.purchases?.suppliers?.name || "Unknown";
        const key = `${supplierId}::${desc}`;

        if (!groups.has(key)) {
          groups.set(key, {
            description: line.description || "",
            supplier_id: supplierId,
            supplier_name: supplierName,
            normalized_unit: line.normalized_unit,
            avg_unit_cost: null,
            total_spend: 0,
            line_count: 0,
            line_ids: [],
            latest_date: line.purchases?.invoice_date || "",
            raw_product_name: line.raw_product_name,
          });
        }

        const group = groups.get(key)!;
        group.line_count++;
        group.line_ids.push(line.id);
        group.total_spend += (line.total_price || 0);
        if (line.purchases?.invoice_date > group.latest_date) {
          group.latest_date = line.purchases.invoice_date;
        }
      }

      // Calculate avg unit cost
      for (const group of groups.values()) {
        if (group.line_count > 0 && group.total_spend > 0) {
          group.avg_unit_cost = group.total_spend / group.line_count;
        }
      }

      // Sort by total spend desc
      return Array.from(groups.values()).sort((a, b) => b.total_spend - a.total_spend);
    },
  });
}

function useAllProducts() {
  return useQuery({
    queryKey: ["all_products_for_mapping"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, display_name, is_active, category, base_unit")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data as Product[];
    },
  });
}

export function UnmappedItemsPanel() {
  const queryClient = useQueryClient();
  const { data: items = [], isLoading } = useUnmappedItems();
  const { data: products = [] } = useAllProducts();
  const [search, setSearch] = useState("");
  const [assignItem, setAssignItem] = useState<UnmappedLine | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [createMode, setCreateMode] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [newBaseUnit, setNewBaseUnit] = useState("");
  const [assigning, setAssigning] = useState(false);

  const filtered = useMemo(() => {
    if (!search) return items;
    const q = search.toLowerCase();
    return items.filter(
      (i) =>
        i.description.toLowerCase().includes(q) ||
        i.supplier_name.toLowerCase().includes(q) ||
        (i.raw_product_name || "").toLowerCase().includes(q)
    );
  }, [items, search]);

  const totalUnmapped = items.length;
  const totalSpend = items.reduce((s, i) => s + i.total_spend, 0);

  const handleAssign = async () => {
    if (!assignItem) return;
    const productId = selectedProductId;
    if (!productId) return toast.error("Select a product");

    setAssigning(true);
    try {
      // 1. Update all matching line items
      for (const lineId of assignItem.line_ids) {
        const { error } = await supabase
          .from("purchase_line_items")
          .update({ final_product_id: productId })
          .eq("id", lineId);
        if (error) throw error;
      }

      // 2. Create invoice_product_mapping for future auto-match
      const normalizedDesc = assignItem.description.trim().toLowerCase();
      const { error: mapErr } = await supabase
        .from("invoice_product_mapping")
        .upsert(
          { invoice_product_name: normalizedDesc, product_id: productId },
          { onConflict: "invoice_product_name" }
        );
      if (mapErr) console.warn("Mapping upsert warning:", mapErr.message);

      // 3. Also create a product_alias
      const { error: aliasErr } = await supabase
        .from("product_aliases")
        .insert({
          product_id: productId,
          alias_name: assignItem.description.trim(),
          alias_type: "invoice",
          is_verified: true,
          supplier_id: assignItem.supplier_id || null,
        });
      if (aliasErr && !aliasErr.message.includes("duplicate")) {
        console.warn("Alias insert warning:", aliasErr.message);
      }

      toast.success(`Assigned ${assignItem.line_count} lines to product`);
      setAssignItem(null);
      setSelectedProductId(null);
      queryClient.invalidateQueries({ queryKey: ["unmapped_purchase_lines"] });
      queryClient.invalidateQueries({ queryKey: ["products_with_details"] });
      queryClient.invalidateQueries({ queryKey: ["invoice_product_mapping"] });
    } catch (err: any) {
      toast.error("Assignment failed: " + err.message);
    } finally {
      setAssigning(false);
    }
  };

  const handleCreateAndAssign = async () => {
    if (!assignItem || !newName.trim()) return toast.error("Enter a product name");

    setAssigning(true);
    try {
      // Create product
      const { data: newProduct, error: createErr } = await supabase
        .from("products")
        .insert({
          name: newName.trim(),
          base_unit: newBaseUnit || null,
          category: newCategory || null,
        })
        .select("id")
        .single();
      if (createErr) throw createErr;

      // Assign all lines
      for (const lineId of assignItem.line_ids) {
        const { error } = await supabase
          .from("purchase_line_items")
          .update({ final_product_id: newProduct.id })
          .eq("id", lineId);
        if (error) throw error;
      }

      // Create mapping
      const normalizedDesc = assignItem.description.trim().toLowerCase();
      await supabase
        .from("invoice_product_mapping")
        .upsert(
          { invoice_product_name: normalizedDesc, product_id: newProduct.id },
          { onConflict: "invoice_product_name" }
        );

      // Create alias
      await supabase.from("product_aliases").insert({
        product_id: newProduct.id,
        alias_name: assignItem.description.trim(),
        alias_type: "invoice",
        is_verified: true,
        supplier_id: assignItem.supplier_id || null,
      });

      toast.success(`Created "${newName.trim()}" and assigned ${assignItem.line_count} lines`);
      setAssignItem(null);
      setCreateMode(false);
      setNewName("");
      setNewCategory("");
      setNewBaseUnit("");
      queryClient.invalidateQueries({ queryKey: ["unmapped_purchase_lines"] });
      queryClient.invalidateQueries({ queryKey: ["products_with_details"] });
      queryClient.invalidateQueries({ queryKey: ["all_products_for_mapping"] });
    } catch (err: any) {
      toast.error("Failed: " + err.message);
    } finally {
      setAssigning(false);
    }
  };

  const openAssign = (item: UnmappedLine) => {
    setAssignItem(item);
    setSelectedProductId(null);
    setCreateMode(false);
    setNewName(item.raw_product_name || item.description);
    setNewCategory("");
    setNewBaseUnit(item.normalized_unit || "");
  };

  const formatCurrency = (v: number) =>
    new Intl.NumberFormat("da-DK", { style: "currency", currency: "DKK", maximumFractionDigits: 0 }).format(v);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Package className="h-5 w-5" />
            Unmapped Invoice Items
            {totalUnmapped > 0 && (
              <Badge variant="destructive">{totalUnmapped}</Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {totalUnmapped > 0 && (
            <div className="flex gap-4 text-sm">
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <Hash className="h-3.5 w-3.5" />
                <span>{totalUnmapped} unique descriptions</span>
              </div>
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <DollarSign className="h-3.5 w-3.5" />
                <span>{formatCurrency(totalSpend)} total spend</span>
              </div>
            </div>
          )}

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search unmapped items..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading unmapped items...</p>
          ) : filtered.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Package className="h-8 w-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm font-medium">
                {items.length === 0 ? "All invoice items are mapped! 🎉" : "No matching items found."}
              </p>
              {items.length === 0 && (
                <p className="text-xs mt-1">Upload invoices to see items here.</p>
              )}
            </div>
          ) : (
            <div className="rounded-md border max-h-[500px] overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Description</TableHead>
                    <TableHead>Supplier</TableHead>
                    <TableHead className="text-right">Unit</TableHead>
                    <TableHead className="text-right">Total Spend</TableHead>
                    <TableHead className="text-center">Lines</TableHead>
                    <TableHead className="text-right">Last Seen</TableHead>
                    <TableHead className="w-24">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((item, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="max-w-[250px]">
                        <p className="font-medium text-sm truncate" title={item.description}>
                          {item.description}
                        </p>
                        {item.raw_product_name && item.raw_product_name !== item.description && (
                          <p className="text-xs text-muted-foreground truncate" title={item.raw_product_name}>
                            {item.raw_product_name}
                          </p>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs">{item.supplier_name}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {item.normalized_unit ? (
                          <Badge variant="secondary" className="text-xs">{item.normalized_unit}</Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm">
                        {formatCurrency(item.total_spend)}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge variant="secondary" className="text-xs">{item.line_count}</Badge>
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">
                        {item.latest_date}
                      </TableCell>
                      <TableCell>
                        <Button size="sm" variant="default" className="h-7 text-xs" onClick={() => openAssign(item)}>
                          <Link2 className="h-3 w-3 mr-1" />
                          Assign
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Assign Dialog */}
      <Dialog open={!!assignItem} onOpenChange={(open) => !open && setAssignItem(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Link2 className="h-4 w-4" />
              Assign to Product
            </DialogTitle>
          </DialogHeader>

          {assignItem && (
            <div className="space-y-4">
              {/* Source info */}
              <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
                <Label className="text-xs text-muted-foreground">Invoice description</Label>
                <p className="text-sm font-medium">{assignItem.description}</p>
                <div className="flex gap-2 text-xs text-muted-foreground">
                  <span>📦 {assignItem.supplier_name}</span>
                  <span>· {assignItem.line_count} lines</span>
                  <span>· {formatCurrency(assignItem.total_spend)}</span>
                </div>
              </div>

              {!createMode ? (
                <>
                  {/* Assign to existing product */}
                  <div className="space-y-2">
                    <Label className="text-sm">Assign to existing product</Label>
                    <ProductCombobox
                      products={products}
                      value={selectedProductId}
                      onValueChange={setSelectedProductId}
                      onCreateNew={(term) => {
                        setCreateMode(true);
                        setNewName(term);
                      }}
                      placeholder="Search products..."
                      triggerClassName="h-9 text-sm"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex-1 border-t" />
                    <span className="text-xs text-muted-foreground">or</span>
                    <div className="flex-1 border-t" />
                  </div>

                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setCreateMode(true)}
                  >
                    <Plus className="h-4 w-4 mr-1" />
                    Create new product
                  </Button>
                </>
              ) : (
                <>
                  {/* Create new product form */}
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <Label className="text-sm">Product name</Label>
                      <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Paper bag 9L" />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-xs">Base unit</Label>
                        <Select value={newBaseUnit || "none"} onValueChange={(v) => setNewBaseUnit(v === "none" ? "" : v)}>
                          <SelectTrigger className="h-8 text-sm">
                            <SelectValue placeholder="Select unit" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Not set</SelectItem>
                            <SelectItem value="kg">kg</SelectItem>
                            <SelectItem value="g">g</SelectItem>
                            <SelectItem value="liter">liter</SelectItem>
                            <SelectItem value="ml">ml</SelectItem>
                            <SelectItem value="pcs">pcs</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Category</Label>
                        <Input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="e.g. Packaging" className="h-8 text-sm" />
                      </div>
                    </div>
                  </div>

                  <Button variant="ghost" size="sm" onClick={() => setCreateMode(false)}>
                    ← Back to search
                  </Button>
                </>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignItem(null)}>Cancel</Button>
            {createMode ? (
              <Button onClick={handleCreateAndAssign} disabled={assigning || !newName.trim()}>
                <Plus className="h-4 w-4 mr-1" />
                {assigning ? "Creating..." : "Create & Assign"}
              </Button>
            ) : (
              <Button onClick={handleAssign} disabled={assigning || !selectedProductId}>
                <ArrowRight className="h-4 w-4 mr-1" />
                {assigning ? "Assigning..." : `Assign ${assignItem?.line_count || 0} lines`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
