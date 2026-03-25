import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Plus, Trash2, Search } from "lucide-react";
import { toast } from "sonner";
import {
  useInvoiceUnits,
  useCreateInvoiceUnit,
  useDeleteInvoiceUnit,
  useProductPackConversions,
  useCreatePackConversion,
  useDeletePackConversion,
} from "@/hooks/useInvoiceUnits";
import { useProducts } from "@/hooks/useInventory";
import { useSuppliers } from "@/hooks/usePurchases";

const UNIT_CATEGORIES = [
  "weight", "volume", "count", "package", "carton", "tray", "sack",
  "bottle", "can", "box", "bag", "bunch", "tub", "pack", "case",
  "bucket", "jar", "roll", "sheet", "portion",
];

export function UnitReviewManager() {
  const { data: units = [], isLoading } = useInvoiceUnits();
  const { data: conversions = [] } = useProductPackConversions();
  const { data: products = [] } = useProducts();
  const { data: suppliers = [] } = useSuppliers();
  const createUnit = useCreateInvoiceUnit();
  const deleteUnit = useDeleteInvoiceUnit();
  const createConversion = useCreatePackConversion();
  const deleteConversion = useDeletePackConversion();

  const [filter, setFilter] = useState("");
  const [newRaw, setNewRaw] = useState("");
  const [newNormalized, setNewNormalized] = useState("");
  const [newCategory, setNewCategory] = useState("count");
  const [newNotes, setNewNotes] = useState("");

  // Pack conversion form
  const [convProductId, setConvProductId] = useState("");
  const [convUnit, setConvUnit] = useState("");
  const [convQty, setConvQty] = useState("");
  const [convBaseUnit, setConvBaseUnit] = useState("");
  const [convNotes, setConvNotes] = useState("");

  const filteredUnits = units.filter(
    (u) =>
      u.raw_unit.toLowerCase().includes(filter.toLowerCase()) ||
      u.normalized_unit.toLowerCase().includes(filter.toLowerCase()) ||
      u.unit_category.toLowerCase().includes(filter.toLowerCase())
  );

  const handleAddUnit = async () => {
    if (!newRaw.trim() || !newNormalized.trim()) {
      toast.error("Raw unit and normalized unit are required");
      return;
    }
    try {
      await createUnit.mutateAsync({
        raw_unit: newRaw.trim().toUpperCase(),
        normalized_unit: newNormalized.trim().toLowerCase(),
        unit_category: newCategory,
        notes: newNotes || null,
      });
      toast.success(`Unit "${newRaw}" added`);
      setNewRaw("");
      setNewNormalized("");
      setNewNotes("");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleAddConversion = async () => {
    if (!convProductId || !convUnit || !convQty || !convBaseUnit) {
      toast.error("All conversion fields are required");
      return;
    }
    try {
      await createConversion.mutateAsync({
        product_id: convProductId,
        normalized_unit: convUnit.toLowerCase(),
        quantity_per_pack: parseFloat(convQty),
        base_unit: convBaseUnit.toLowerCase(),
        notes: convNotes || null,
      });
      toast.success("Pack conversion added");
      setConvProductId("");
      setConvUnit("");
      setConvQty("");
      setConvBaseUnit("");
      setConvNotes("");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Unit Dictionary */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Invoice Unit Dictionary ({units.length})</CardTitle>
            <div className="relative w-48">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter units..."
                className="h-8 text-xs pl-7"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Add form */}
          <div className="flex gap-2 items-end flex-wrap">
            <div>
              <label className="text-[10px] text-muted-foreground">Raw Unit</label>
              <Input value={newRaw} onChange={(e) => setNewRaw(e.target.value)} className="h-8 text-xs w-24" placeholder="e.g. DS" />
            </div>
            <div>
              <label className="text-[10px] text-muted-foreground">Normalized</label>
              <Input value={newNormalized} onChange={(e) => setNewNormalized(e.target.value)} className="h-8 text-xs w-24" placeholder="e.g. can" />
            </div>
            <div>
              <label className="text-[10px] text-muted-foreground">Category</label>
              <Select value={newCategory} onValueChange={setNewCategory}>
                <SelectTrigger className="h-8 text-xs w-28"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {UNIT_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c} className="text-xs">{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[10px] text-muted-foreground">Notes</label>
              <Input value={newNotes} onChange={(e) => setNewNotes(e.target.value)} className="h-8 text-xs w-40" placeholder="Optional" />
            </div>
            <Button size="sm" className="h-8 text-xs gap-1" onClick={handleAddUnit} disabled={createUnit.isPending}>
              <Plus className="h-3 w-3" /> Add
            </Button>
          </div>

          {/* Table */}
          <div className="rounded-md border overflow-auto max-h-[400px]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Raw Unit</TableHead>
                  <TableHead className="text-xs">Normalized</TableHead>
                  <TableHead className="text-xs">Category</TableHead>
                  <TableHead className="text-xs">Notes</TableHead>
                  <TableHead className="text-xs">Supplier</TableHead>
                  <TableHead className="text-xs w-[40px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow><TableCell colSpan={6} className="text-center text-xs text-muted-foreground py-8">Loading...</TableCell></TableRow>
                ) : filteredUnits.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="text-center text-xs text-muted-foreground py-8">No units found</TableCell></TableRow>
                ) : (
                  filteredUnits.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell className="p-2 text-xs font-mono font-bold">{u.raw_unit}</TableCell>
                      <TableCell className="p-2 text-xs">{u.normalized_unit}</TableCell>
                      <TableCell className="p-2">
                        <Badge variant="outline" className="text-[10px]">{u.unit_category}</Badge>
                      </TableCell>
                      <TableCell className="p-2 text-xs text-muted-foreground">{u.notes || "—"}</TableCell>
                      <TableCell className="p-2 text-xs text-muted-foreground">{u.supplier_id ? "Supplier-specific" : "Global"}</TableCell>
                      <TableCell className="p-2">
                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => deleteUnit.mutate(u.id)}>
                          <Trash2 className="h-3 w-3 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Pack Conversions */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Product Pack Conversions ({conversions.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2 items-end flex-wrap">
            <div>
              <label className="text-[10px] text-muted-foreground">Product</label>
              <Select value={convProductId} onValueChange={setConvProductId}>
                <SelectTrigger className="h-8 text-xs w-44"><SelectValue placeholder="Select product" /></SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id} className="text-xs">{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[10px] text-muted-foreground">Normalized Unit</label>
              <Input value={convUnit} onChange={(e) => setConvUnit(e.target.value)} className="h-8 text-xs w-24" placeholder="e.g. can" />
            </div>
            <div>
              <label className="text-[10px] text-muted-foreground">Qty per Pack</label>
              <Input type="number" step="0.01" value={convQty} onChange={(e) => setConvQty(e.target.value)} className="h-8 text-xs w-20" placeholder="10" />
            </div>
            <div>
              <label className="text-[10px] text-muted-foreground">Base Unit</label>
              <Input value={convBaseUnit} onChange={(e) => setConvBaseUnit(e.target.value)} className="h-8 text-xs w-20" placeholder="liter" />
            </div>
            <div>
              <label className="text-[10px] text-muted-foreground">Notes</label>
              <Input value={convNotes} onChange={(e) => setConvNotes(e.target.value)} className="h-8 text-xs w-36" placeholder="Optional" />
            </div>
            <Button size="sm" className="h-8 text-xs gap-1" onClick={handleAddConversion} disabled={createConversion.isPending}>
              <Plus className="h-3 w-3" /> Add
            </Button>
          </div>

          <div className="rounded-md border overflow-auto max-h-[400px]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Product</TableHead>
                  <TableHead className="text-xs">Unit</TableHead>
                  <TableHead className="text-xs text-right">Qty/Pack</TableHead>
                  <TableHead className="text-xs">Base Unit</TableHead>
                  <TableHead className="text-xs">Notes</TableHead>
                  <TableHead className="text-xs w-[40px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {conversions.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="text-center text-xs text-muted-foreground py-8">No conversions yet</TableCell></TableRow>
                ) : (
                  conversions.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="p-2 text-xs">{c.products?.name || c.product_id}</TableCell>
                      <TableCell className="p-2 text-xs font-mono">{c.normalized_unit}</TableCell>
                      <TableCell className="p-2 text-xs text-right font-mono">{c.quantity_per_pack}</TableCell>
                      <TableCell className="p-2 text-xs">{c.base_unit}</TableCell>
                      <TableCell className="p-2 text-xs text-muted-foreground">{c.notes || "—"}</TableCell>
                      <TableCell className="p-2">
                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => deleteConversion.mutate(c.id)}>
                          <Trash2 className="h-3 w-3 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
