import { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, CheckCircle, Layers, Save, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  useSharedCountEntries,
  type SharedCountSession,
} from "@/hooks/useSharedStorage";

interface MemberLocation {
  locationId: string;
  locationName: string;
}

interface Props {
  session: SharedCountSession;
  groupName: string;
  members: MemberLocation[];
  onDone: () => void;
  onBack: () => void;
}

interface AggregatedProduct {
  productId: string;
  productName: string;
  totalQty: number;
  zoneBreakdown: { zoneName: string; qty: number }[];
}

export function SharedCountAllocation({ session, groupName, members, onDone, onBack }: Props) {
  const { user } = useAuth();
  const { data: entries = [] } = useSharedCountEntries(session.id);
  const [allocations, setAllocations] = useState<Record<string, Record<string, number>>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Aggregate entries by product
  const aggregated = useMemo(() => {
    const map = new Map<string, AggregatedProduct>();
    for (const e of entries) {
      const existing = map.get(e.product_id);
      const zoneName = e.storage_zones?.name || "Unknown";
      const qty = Number(e.quantity);
      if (existing) {
        existing.totalQty += qty;
        existing.zoneBreakdown.push({ zoneName, qty });
      } else {
        map.set(e.product_id, {
          productId: e.product_id,
          productName: e.products?.display_name || e.products?.name || "Unknown",
          totalQty: qty,
          zoneBreakdown: [{ zoneName, qty }],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.productName.localeCompare(b.productName));
  }, [entries]);

  const updateAllocation = (productId: string, locationId: string, value: number) => {
    setAllocations((prev) => ({
      ...prev,
      [productId]: { ...(prev[productId] || {}), [locationId]: value },
    }));
  };

  const getAllocatedTotal = (productId: string) => {
    const alloc = allocations[productId];
    if (!alloc) return 0;
    return Object.values(alloc).reduce((sum, v) => sum + (v || 0), 0);
  };

  const getRemaining = (product: AggregatedProduct) => {
    return product.totalQty - getAllocatedTotal(product.productId);
  };

  // Auto-fill: give everything to one location
  const autoFillSingle = (locationId: string) => {
    const newAlloc: Record<string, Record<string, number>> = {};
    for (const p of aggregated) {
      newAlloc[p.productId] = {};
      for (const m of members) {
        newAlloc[p.productId][m.locationId] = m.locationId === locationId ? p.totalQty : 0;
      }
    }
    setAllocations(newAlloc);
  };

  // Auto-fill: split evenly
  const autoFillEven = () => {
    const newAlloc: Record<string, Record<string, number>> = {};
    for (const p of aggregated) {
      const perLoc = Math.floor(p.totalQty / members.length);
      const remainder = p.totalQty - perLoc * members.length;
      newAlloc[p.productId] = {};
      members.forEach((m, i) => {
        newAlloc[p.productId][m.locationId] = perLoc + (i === 0 ? remainder : 0);
      });
    }
    setAllocations(newAlloc);
  };

  const hasErrors = aggregated.some((p) => {
    const rem = getRemaining(p);
    return rem !== 0 && getAllocatedTotal(p.productId) > 0;
  });

  const allAllocated = aggregated.every((p) => getRemaining(p) === 0);

  const handleSave = async () => {
    if (!allAllocated) {
      toast.error("All products must be fully allocated before saving");
      return;
    }

    setSaving(true);
    try {
      // 1. Upsert count_allocations
      const allocRows: { session_id: string; product_id: string; location_id: string; allocated_qty: number }[] = [];
      for (const p of aggregated) {
        const alloc = allocations[p.productId] || {};
        for (const m of members) {
          const qty = alloc[m.locationId] || 0;
          allocRows.push({
            session_id: session.id,
            product_id: p.productId,
            location_id: m.locationId,
            allocated_qty: qty,
          });
        }
      }

      // Delete old allocations for this session then insert new
      await supabase.from("count_allocations").delete().eq("session_id", session.id);
      const { error: allocErr } = await supabase.from("count_allocations").insert(allocRows);
      if (allocErr) throw allocErr;

      // 2. Upsert inventory_snapshots for each location
      for (const m of members) {
        for (const p of aggregated) {
          const qty = allocations[p.productId]?.[m.locationId] || 0;
          // Use RPC for proper upsert with storage zone handling
          // For shared storage allocations, we write the total as storage_qty
          const { error: snapErr } = await supabase.rpc("upsert_inventory_snapshot", {
            _location_id: m.locationId,
            _product_id: p.productId,
            _date: session.date,
            _zone: "storage",
            _qty: qty,
            _counted_by: user?.id || null,
          });
          if (snapErr) throw snapErr;
        }
      }

      // 3. Update session status to 'allocated'
      await supabase
        .from("shared_count_sessions")
        .update({ status: "allocated", allocated_by: user?.id, completed_at: new Date().toISOString() })
        .eq("id", session.id);

      toast.success(`Stock allocated to ${members.length} locations and inventory updated`);
      setSaved(true);
    } catch (err: any) {
      toast.error("Failed to save allocations: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  if (saved) {
    return (
      <div className="space-y-4">
        <Card>
          <CardContent className="pt-12 pb-12 text-center space-y-4">
            <CheckCircle className="h-16 w-16 mx-auto text-primary" />
            <h2 className="text-2xl font-bold">Allocation Complete</h2>
            <p className="text-muted-foreground max-w-md mx-auto">
              Stock has been allocated and inventory snapshots updated for {members.map((m) => m.locationName).join(" and ")}.
            </p>
          </CardContent>
        </Card>
        <Button className="w-full h-12" onClick={onDone}>
          Done
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Back
        </Button>
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-primary" />
          <span className="font-medium text-sm">Allocate — {groupName}</span>
        </div>
        <Badge variant="secondary" className="ml-auto">{session.date}</Badge>
      </div>

      {/* Quick-fill buttons */}
      <Card>
        <CardContent className="pt-4 pb-4">
          <p className="text-sm text-muted-foreground mb-3">Quick fill:</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={autoFillEven}>
              Split evenly
            </Button>
            {members.map((m) => (
              <Button key={m.locationId} variant="outline" size="sm" onClick={() => autoFillSingle(m.locationId)}>
                All → {m.locationName}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Allocation table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            {aggregated.length} products to allocate
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[140px]">Product</TableHead>
                  <TableHead className="text-right w-[80px]">Total</TableHead>
                  {members.map((m) => (
                    <TableHead key={m.locationId} className="text-center min-w-[100px]">
                      {m.locationName}
                    </TableHead>
                  ))}
                  <TableHead className="text-right w-[80px]">Remaining</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {aggregated.map((p) => {
                  const remaining = getRemaining(p);
                  const isOver = remaining < 0;
                  const isComplete = remaining === 0 && getAllocatedTotal(p.productId) > 0;
                  return (
                    <TableRow key={p.productId} className={isComplete ? "bg-primary/5" : isOver ? "bg-destructive/5" : ""}>
                      <TableCell>
                        <div>
                          <span className="font-medium text-sm">{p.productName}</span>
                          <div className="text-xs text-muted-foreground">
                            {p.zoneBreakdown.map((z) => `${z.zoneName}: ${z.qty}`).join(", ")}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-semibold">{p.totalQty}</TableCell>
                      {members.map((m) => (
                        <TableCell key={m.locationId} className="text-center p-1">
                          <Input
                            type="number"
                            inputMode="decimal"
                            className="h-8 w-20 mx-auto text-center text-sm font-mono"
                            value={allocations[p.productId]?.[m.locationId] ?? ""}
                            onChange={(e) => updateAllocation(p.productId, m.locationId, Number(e.target.value))}
                          />
                        </TableCell>
                      ))}
                      <TableCell className="text-right">
                        <span className={`font-semibold text-sm ${isOver ? "text-destructive" : isComplete ? "text-primary" : "text-muted-foreground"}`}>
                          {remaining}
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {aggregated.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3 + members.length} className="text-center text-muted-foreground py-8">
                      No counted products found for this session.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Warnings / Save */}
      {hasErrors && (
        <div className="flex items-center gap-2 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4" />
          Some products are over- or under-allocated.
        </div>
      )}

      <Button
        className="w-full h-12 text-lg"
        onClick={handleSave}
        disabled={saving || !allAllocated || aggregated.length === 0}
      >
        <Save className="h-5 w-5 mr-2" />
        {saving ? "Saving..." : `Save Allocations & Update Inventory`}
      </Button>
    </div>
  );
}
