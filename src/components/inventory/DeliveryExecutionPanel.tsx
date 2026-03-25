import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, AlertTriangle, Printer } from "lucide-react";
import { toast } from "sonner";
import { useLocationsNew } from "@/hooks/useLocationsNew";
import { useDeliveryRequests, useDeliveryExecutions, useCreateDeliveryExecution, useUpdateDeliveryRequestStatus } from "@/hooks/useDeliveries";
import { useInventoryBalances } from "@/hooks/useInventory";
import { useCostCenters } from "@/hooks/useCostCenters";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export function DeliveryExecutionPanel() {
  const { data: locations = [] } = useLocationsNew();
  const { data: pendingRequests = [], isLoading } = useDeliveryRequests("pending");
  const { data: costCenters = [] } = useCostCenters();
  const createExecution = useCreateDeliveryExecution();
  const updateStatus = useUpdateDeliveryRequestStatus();
  const { user } = useAuth();

  // Get storage cost center for stock check
  const storageCc = costCenters.find((cc) => cc.name === "Storage Søborg");
  const { data: storageBalances = [] } = useInventoryBalances(storageCc?.id);

  const [deliveredQtys, setDeliveredQtys] = useState<Record<string, number>>({});

  const getStockForProduct = (productId: string) => {
    const balance = storageBalances.find((b: any) => b.product_id === productId);
    return balance ? Number(balance.qty_on_hand) : 0;
  };

  const handleDeliver = async (request: any) => {
    const qty = deliveredQtys[request.id] ?? request.quantity_requested;
    if (qty <= 0) return toast.error("Enter delivery quantity");

    const stock = getStockForProduct(request.product_id);
    if (qty > stock) {
      return toast.error(`Insufficient stock! Only ${stock} available in Storage.`);
    }

    try {
      // Create execution record
      await createExecution.mutateAsync({
        request_id: request.id,
        product_id: request.product_id,
        quantity_delivered: qty,
      });

      // Create stock movements: out from Storage, in to location
      const storageLocation = storageCc;
      if (storageLocation) {
        // Find a default unit for the product
        const { data: product } = await supabase.from("products").select("default_unit_id").eq("id", request.product_id).single();
        const unitId = product?.default_unit_id;
        if (unitId) {
          // Transfer out from storage
          await supabase.from("inventory_movements").insert({
            location_id: storageLocation.id,
            product_id: request.product_id,
            qty: -qty,
            unit_id: unitId,
            movement_type: "transfer_out",
            reference_type: "delivery",
            reference_id: request.id,
            created_by: user?.id,
          });

          // Transfer in to destination (find cost center by matching location name)
          const destLocation = locations.find((l) => l.id === request.location_id);
          const destCc = costCenters.find((cc) => cc.name === destLocation?.name);
          if (destCc) {
            await supabase.from("inventory_movements").insert({
              location_id: destCc.id,
              product_id: request.product_id,
              qty: qty,
              unit_id: unitId,
              movement_type: "transfer_in",
              reference_type: "delivery",
              reference_id: request.id,
              created_by: user?.id,
            });
          }
        }
      }

      // Update request status
      await updateStatus.mutateAsync({ id: request.id, status: "delivered" });
      toast.success(`Delivered ${qty} to ${request.locations?.name}`);
    } catch (e: any) {
      toast.error(`Failed: ${e.message}`);
    }
  };

  const handlePrint = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const rows = pendingRequests
      .map(
        (r) => `
        <tr>
          <td>${r.locations?.name || "—"}</td>
          <td>${r.products?.name || "—"}</td>
          <td>${r.quantity_requested}</td>
          <td style="width:80px"></td>
        </tr>`
      )
      .join("");

    printWindow.document.write(`
      <html><head><title>Delivery List</title>
      <style>
        body { font-family: sans-serif; padding: 20px; }
        table { width: 100%; border-collapse: collapse; }
        th, td { border: 1px solid #ccc; padding: 8px; text-align: left; }
        th { background: #f5f5f5; }
      </style></head>
      <body>
        <h2>Delivery List — ${new Date().toLocaleDateString()}</h2>
        <table>
          <thead><tr><th>Location</th><th>Product</th><th>Requested</th><th>Delivered</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </body></html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  // Group requests by location
  const byLocation = pendingRequests.reduce((acc, r) => {
    const name = r.locations?.name || "Unknown";
    if (!acc[name]) acc[name] = [];
    acc[name].push(r);
    return acc;
  }, {} as Record<string, typeof pendingRequests>);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>🚚 Delivery Execution</CardTitle>
        {pendingRequests.length > 0 && (
          <Button variant="outline" size="sm" onClick={handlePrint}>
            <Printer className="h-4 w-4 mr-1" /> Print List
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
        ) : pendingRequests.length === 0 ? (
          <p className="text-sm text-muted-foreground">No pending deliveries.</p>
        ) : (
          <div className="space-y-6">
            {Object.entries(byLocation).map(([locationName, reqs]) => (
              <div key={locationName}>
                <h3 className="font-semibold text-sm mb-2">📍 {locationName}</h3>
                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Product</TableHead>
                        <TableHead>Requested</TableHead>
                        <TableHead>In Storage</TableHead>
                        <TableHead>Deliver</TableHead>
                        <TableHead className="w-24"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {reqs.map((r) => {
                        const stock = getStockForProduct(r.product_id);
                        const insufficient = r.quantity_requested > stock;
                        return (
                          <TableRow key={r.id}>
                            <TableCell>{r.products?.name || "—"}</TableCell>
                            <TableCell>{r.quantity_requested}</TableCell>
                            <TableCell>
                              <span className={insufficient ? "text-destructive font-medium" : ""}>
                                {stock}
                                {insufficient && <AlertTriangle className="inline h-3 w-3 ml-1" />}
                              </span>
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                className="w-20"
                                defaultValue={r.quantity_requested}
                                onChange={(e) =>
                                  setDeliveredQtys((prev) => ({ ...prev, [r.id]: Number(e.target.value) }))
                                }
                              />
                            </TableCell>
                            <TableCell>
                              <Button
                                size="sm"
                                onClick={() => handleDeliver(r)}
                                disabled={createExecution.isPending}
                              >
                                <CheckCircle className="h-4 w-4 mr-1" /> Done
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
