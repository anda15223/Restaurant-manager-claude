import { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Plus, Send } from "lucide-react";
import { toast } from "sonner";
import { useLocationsNew } from "@/hooks/useLocationsNew";
import { useProducts } from "@/hooks/useInventory";
import { useDeliveryRequests, useCreateDeliveryRequest } from "@/hooks/useDeliveries";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";

function useLocationProductIds(locationId: string | null) {
  return useQuery({
    queryKey: ["location_product_ids", locationId],
    queryFn: async () => {
      if (!locationId) return null;
      const { data, error } = await supabase
        .from("location_products")
        .select("product_id")
        .eq("location_id", locationId);
      if (error) throw error;
      return new Set(data.map((lp) => lp.product_id));
    },
    enabled: !!locationId,
  });
}

export function DeliveryRequestPanel() {
  const { data: locations = [] } = useLocationsNew();
  const { data: products = [] } = useProducts();
  const { data: requests = [], isLoading } = useDeliveryRequests();
  const createRequest = useCreateDeliveryRequest();

  const [locationId, setLocationId] = useState("");
  const [items, setItems] = useState<{ product_id: string; quantity: number }[]>([
    { product_id: "", quantity: 0 },
  ]);

  const { data: locationProductIds } = useLocationProductIds(locationId || null);

  const restaurants = locations.filter((l) => l.type === "restaurant");

  const filteredProducts = useMemo(() => {
    if (!locationId || !locationProductIds) return products;
    return products.filter((p) => locationProductIds.has(p.id));
  }, [products, locationId, locationProductIds]);

  const addItem = () => setItems((prev) => [...prev, { product_id: "", quantity: 0 }]);
  const removeItem = (i: number) => setItems((prev) => prev.filter((_, idx) => idx !== i));
  const updateItem = (i: number, field: string, value: any) =>
    setItems((prev) => prev.map((item, idx) => (idx === i ? { ...item, [field]: value } : item)));

  const handleSubmit = async () => {
    if (!locationId) return toast.error("Select a location");
    const valid = items.filter((it) => it.product_id && it.quantity > 0);
    if (valid.length === 0) return toast.error("Add at least one product");

    try {
      for (const item of valid) {
        await createRequest.mutateAsync({
          location_id: locationId,
          product_id: item.product_id,
          quantity_requested: item.quantity,
        });
      }
      toast.success(`${valid.length} delivery request(s) submitted`);
      setItems([{ product_id: "", quantity: 0 }]);
    } catch {
      toast.error("Failed to submit requests");
    }
  };

  const statusColor = (s: string) => {
    switch (s) {
      case "pending": return "secondary";
      case "in_progress": return "default";
      case "delivered": return "outline";
      default: return "secondary";
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>📋 New Delivery Request</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Select value={locationId} onValueChange={setLocationId}>
            <SelectTrigger>
              <SelectValue placeholder="Which location needs products?" />
            </SelectTrigger>
            <SelectContent>
              {restaurants.map((l) => (
                <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="space-y-2">
            {items.map((item, i) => (
              <div key={i} className="flex gap-2 items-center">
                <Select value={item.product_id} onValueChange={(v) => updateItem(i, "product_id", v)}>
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
                  placeholder="Qty"
                  className="w-24"
                  value={item.quantity || ""}
                  onChange={(e) => updateItem(i, "quantity", Number(e.target.value))}
                />
                {items.length > 1 && (
                  <Button size="icon" variant="ghost" onClick={() => removeItem(i)}>✕</Button>
                )}
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addItem}>
              <Plus className="h-4 w-4 mr-1" /> Add product
            </Button>
          </div>

          <Button onClick={handleSubmit} disabled={createRequest.isPending} className="w-full">
            <Send className="h-4 w-4 mr-2" /> Submit Request
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>📦 Recent Requests</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : requests.length === 0 ? (
            <p className="text-sm text-muted-foreground">No delivery requests yet.</p>
          ) : (
            <div className="rounded-md border max-h-96 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead>Qty</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {requests.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="text-sm">{r.date}</TableCell>
                      <TableCell>{r.locations?.name || "—"}</TableCell>
                      <TableCell>{r.products?.name || "—"}</TableCell>
                      <TableCell>{r.quantity_requested}</TableCell>
                      <TableCell>
                        <Badge variant={statusColor(r.status)}>{r.status}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
