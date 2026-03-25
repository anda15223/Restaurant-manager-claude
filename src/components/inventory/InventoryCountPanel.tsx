import { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Plus, Save, AlertTriangle, CheckCircle } from "lucide-react";
import { toast } from "sonner";
import { useLocationsNew } from "@/hooks/useLocationsNew";
import { useProducts } from "@/hooks/useInventory";
import { useInventoryBalances } from "@/hooks/useInventory";
import { useCreateInventorySnapshot, useInventorySnapshots } from "@/hooks/useInventorySnapshots";
import { useCostCenters } from "@/hooks/useCostCenters";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";

export function InventoryCountPanel() {
  const { data: locations = [] } = useLocationsNew();
  const { data: products = [] } = useProducts();
  const { data: costCenters = [] } = useCostCenters();
  const createSnapshot = useCreateInventorySnapshot();

  const [locationId, setLocationId] = useState("");
  const [counts, setCounts] = useState<{ product_id: string; quantity: number }[]>([
    { product_id: "", quantity: 0 },
  ]);
  const [date] = useState(new Date().toISOString().split("T")[0]);

  // Get expected stock from inventory_balances via cost_centers
  const selectedLocation = locations.find((l) => l.id === locationId);
  const matchingCc = costCenters.find((cc) => cc.name === selectedLocation?.name);
  const { data: balances = [] } = useInventoryBalances(matchingCc?.id);
  const { data: snapshots = [] } = useInventorySnapshots(locationId, date);

  const { data: locationProductIds } = useQuery({
    queryKey: ["location_product_ids", locationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("location_products")
        .select("product_id")
        .eq("location_id", locationId);
      if (error) throw error;
      return new Set(data.map((lp) => lp.product_id));
    },
    enabled: !!locationId,
  });

  const filteredProducts = useMemo(() => {
    if (!locationId || !locationProductIds) return products;
    return products.filter((p) => locationProductIds.has(p.id));
  }, [products, locationId, locationProductIds]);

  const addRow = () => setCounts((prev) => [...prev, { product_id: "", quantity: 0 }]);
  const removeRow = (i: number) => setCounts((prev) => prev.filter((_, idx) => idx !== i));
  const updateRow = (i: number, field: string, value: any) =>
    setCounts((prev) => prev.map((item, idx) => (idx === i ? { ...item, [field]: value } : item)));

  const getExpectedQty = (productId: string) => {
    const b = balances.find((b: any) => b.product_id === productId);
    return b ? Number(b.qty_on_hand) : 0;
  };

  const handleSave = async () => {
    if (!locationId) return toast.error("Select a location");
    const valid = counts.filter((c) => c.product_id && c.quantity >= 0);
    if (valid.length === 0) return toast.error("Add at least one count");

    try {
      for (const c of valid) {
        await createSnapshot.mutateAsync({
          location_id: locationId,
          product_id: c.product_id,
          quantity: c.quantity,
          date,
        });
      }
      toast.success(`${valid.length} count(s) saved`);
      setCounts([{ product_id: "", quantity: 0 }]);
    } catch {
      toast.error("Failed to save counts");
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>📋 Stock Count</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Count your actual stock and the system will compare with expected quantities.
          </p>

          <Select value={locationId} onValueChange={setLocationId}>
            <SelectTrigger>
              <SelectValue placeholder="Select location..." />
            </SelectTrigger>
            <SelectContent>
              {locations.map((l) => (
                <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="space-y-2">
            {counts.map((c, i) => {
              const expected = c.product_id ? getExpectedQty(c.product_id) : null;
              const diff = expected !== null && c.quantity ? c.quantity - expected : null;
              return (
                <div key={i} className="flex gap-2 items-center">
                  <Select value={c.product_id} onValueChange={(v) => updateRow(i, "product_id", v)}>
                    <SelectTrigger className="flex-1">
                      <SelectValue placeholder="Product..." />
                    </SelectTrigger>
                    <SelectContent>
                      {filteredProducts.map((p) => (
                        <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    type="number"
                    placeholder="Actual qty"
                    className="w-24"
                    value={c.quantity || ""}
                    onChange={(e) => updateRow(i, "quantity", Number(e.target.value))}
                  />
                  {expected !== null && (
                    <span className="text-xs text-muted-foreground w-20">
                      Exp: {expected}
                    </span>
                  )}
                  {diff !== null && diff !== 0 && (
                    <Badge variant={diff > 0 ? "outline" : "destructive"} className="text-xs">
                      {diff > 0 ? `+${diff}` : diff}
                    </Badge>
                  )}
                  {counts.length > 1 && (
                    <Button size="icon" variant="ghost" onClick={() => removeRow(i)}>✕</Button>
                  )}
                </div>
              );
            })}
            <Button variant="outline" size="sm" onClick={addRow}>
              <Plus className="h-4 w-4 mr-1" /> Add product
            </Button>
          </div>

          <Button onClick={handleSave} disabled={createSnapshot.isPending} className="w-full">
            <Save className="h-4 w-4 mr-2" /> Save Count
          </Button>
        </CardContent>
      </Card>

      {/* Today's counts with discrepancies */}
      {snapshots.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Today's Counts — Discrepancies</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>Counted</TableHead>
                    <TableHead>Expected</TableHead>
                    <TableHead>Diff</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {snapshots.map((s) => {
                    const expected = getExpectedQty(s.product_id);
                    const diff = s.quantity - expected;
                    return (
                      <TableRow key={s.id}>
                        <TableCell>{s.products?.name || "—"}</TableCell>
                        <TableCell>{s.quantity}</TableCell>
                        <TableCell>{expected}</TableCell>
                        <TableCell>
                          {diff === 0 ? (
                            <CheckCircle className="h-4 w-4 text-primary" />
                          ) : (
                            <span className="flex items-center gap-1 text-destructive">
                              <AlertTriangle className="h-3 w-3" />
                              {diff > 0 ? `+${diff}` : diff}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
