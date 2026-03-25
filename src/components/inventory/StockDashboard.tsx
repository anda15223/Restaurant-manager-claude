import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { ProductLedgerDialog } from "./ProductLedgerDialog";
import { ProductSetupDialog } from "./ProductSetupDialog";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useLocationsNew } from "@/hooks/useLocationsNew";
import { useCostCenters } from "@/hooks/useCostCenters";
import { useProducts } from "@/hooks/useInventory";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { CalendarIcon, TrendingUp, Package, ClipboardCheck, Search, ChevronDown, RefreshCw, Loader2, Settings2, Download, FileText } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { type PackConversionRow, decomposeToThreeLevels, analyseConversionChain, validateConversionSetup } from "@/lib/packConversions";

const normalizeDanish = (s: string) =>
  s.toLowerCase().replace(/ø/g, "o").replace(/å/g, "a").replace(/æ/g, "ae");

const STANDARD_BASE_UNITS = new Set(["kg", "g", "liter", "litre", "l", "ml", "pcs"]);

const formatNum = (val: number) => {
  if (val === 0) return "0";
  return val % 1 === 0 ? String(val) : val.toFixed(2);
};

// decomposeStock is now handled by the unified decomposeToThreeLevels from packConversions.ts

function exportStockToCSV(rows: StockRow[], locationName: string) {
  const headers = ["Supplier", "Product Code", "Product Name", "Display Name", "Storage Type", "Bulk Qty", "Bulk Unit", "Operational Qty", "Operational Unit", "Measurement Qty", "Measurement Unit", "Unit Cost (DKK)", "Stock Value (DKK)"];
  const csvRows = [headers.join(",")];
  for (const row of rows) {
    csvRows.push([
      `"${row.supplierName}"`,
      `"${row.supplierCode}"`,
      `"${row.name}"`,
      `"${row.displayName}"`,
      row.storageType || "",
      row.bulkQty != null ? row.bulkQty.toFixed(2) : "",
      row.bulkUnit || "",
      row.operationalQty != null ? row.operationalQty.toFixed(2) : "",
      row.operationalUnit || "",
      row.measurementQty != null ? row.measurementQty.toFixed(2) : "",
      row.measurementUnit || "",
      row.unitCost.toFixed(2),
      row.stockValue.toFixed(2),
    ].join(","));
  }
  const blob = new Blob(["\uFEFF" + csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `inventory_${locationName || "all"}_${format(new Date(), "yyyy-MM-dd")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportStockToPDF(rows: StockRow[], locationName: string, totalValue: number) {
  const printWindow = window.open("", "_blank");
  if (!printWindow) { toast.error("Please allow popups to generate the PDF report"); return; }

  const storageLabel = (t: string) => t === "fridge" ? "Fridge" : t === "freezer" ? "Freezer" : t === "dry" ? "Dry" : t || "—";

  // Group by supplier
  const grouped: Record<string, StockRow[]> = {};
  for (const row of rows) {
    const key = row.supplierName || "Unknown Supplier";
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(row);
  }

  let tableHtml = "";
  for (const [supplier, supplierRows] of Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b))) {
    const supplierTotal = supplierRows.reduce((s, r) => s + r.stockValue, 0);
    tableHtml += `<tr class="supplier-row"><td colspan="8"><strong>${supplier}</strong> (${supplierRows.length} products) — ${supplierTotal.toLocaleString("da-DK", { minimumFractionDigits: 2 })} DKK</td></tr>`;
    for (const row of supplierRows) {
      tableHtml += `<tr>
        <td>${row.supplierCode || "—"}</td>
        <td>${row.displayName || row.name}</td>
        <td>${storageLabel(row.storageType)}</td>
        <td class="num">${row.bulkQty != null ? `${formatNum(row.bulkQty)} ${row.bulkUnit}` : "—"}</td>
        <td class="num">${row.operationalQty != null ? `${formatNum(row.operationalQty)} ${row.operationalUnit}` : "—"}</td>
        <td class="num">${row.measurementQty != null ? `${formatNum(row.measurementQty)} ${row.measurementUnit}` : "—"}</td>
        <td class="num">${row.unitCost.toFixed(2)}</td>
        <td class="num">${row.stockValue.toLocaleString("da-DK", { minimumFractionDigits: 2 })}</td>
      </tr>`;
    }
  }

  printWindow.document.write(`<!DOCTYPE html><html><head><title>Inventory Report — ${locationName || "All Locations"}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Arial, sans-serif; font-size: 11px; padding: 20px; color: #222; }
  h1 { font-size: 18px; margin-bottom: 4px; }
  .meta { color: #666; margin-bottom: 16px; font-size: 12px; }
  .total { font-size: 14px; font-weight: bold; margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #ddd; padding: 4px 8px; text-align: left; }
  th { background: #f5f5f5; font-weight: 600; }
  .num { text-align: right; }
  .supplier-row { background: #f0f4f8; }
  .supplier-row td { border-bottom: 2px solid #ccc; padding: 6px 8px; }
  @media print { body { padding: 0; } }
</style></head><body>
  <h1>📦 Inventory Report — ${locationName || "All Locations"}</h1>
  <p class="meta">Generated: ${format(new Date(), "dd/MM/yyyy HH:mm")}</p>
  <p class="total">Total Stock Value: ${totalValue.toLocaleString("da-DK", { minimumFractionDigits: 2 })} DKK</p>
  <table>
    <thead><tr>
      <th>Code</th><th>Product</th><th>Storage</th>
      <th class="num">Bulk</th><th class="num">Operational</th><th class="num">Measurement</th>
      <th class="num">Unit Cost</th><th class="num">Value (DKK)</th>
    </tr></thead>
    <tbody>${tableHtml}</tbody>
  </table>
</body></html>`);
  printWindow.document.close();
  setTimeout(() => printWindow.print(), 500);
}

interface MovementRow {
  id: string;
  product_id: string;
  qty: number;
  unit_cost: number | null;
  supplier_qty: number | null;
  supplier_unit: string | null;
  movement_type: string;
  created_at: string;
  location_id: string;
  reference_id: string | null;
  reference_type: string | null;
}

function useMovements(locationId?: string) {
  return useQuery({
    queryKey: ["inventory_movements_dashboard", locationId],
    queryFn: async () => {
      let query = supabase
        .from("inventory_movements")
        .select("id, product_id, qty, unit_cost, supplier_qty, supplier_unit, movement_type, created_at, location_id, reference_id, reference_type, unit_id, units(code)")
        .order("created_at", { ascending: true });
      if (locationId) query = query.eq("location_id", locationId);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as (MovementRow & { units?: { code: string } | null })[];
    },
  });
}

function useSnapshots(locationId?: string) {
  return useQuery({
    queryKey: ["inventory_snapshots_dashboard", locationId],
    queryFn: async () => {
      let query = supabase
        .from("inventory_snapshots")
        .select("*, products(name, display_name, base_unit)")
        .order("date", { ascending: false });
      if (locationId) query = query.eq("location_id", locationId);
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },
    enabled: !!locationId,
  });
}

interface PurchaseSupplierRef {
  name: string;
  supplierId: string | null;
}

// Maps purchase_id -> supplier reference (name + supplier_id) for movements with reference_type = 'purchase'|'invoice'
function usePurchaseSupplierMap(movements: MovementRow[]) {
  const purchaseIds = useMemo(() => {
    const ids = new Set<string>();
    for (const mv of movements) {
      if (mv.reference_id && (mv.reference_type === "purchase" || mv.reference_type === "invoice")) {
        ids.add(mv.reference_id);
      }
    }
    return Array.from(ids);
  }, [movements]);

  return useQuery({
    queryKey: ["purchase_supplier_map", purchaseIds],
    queryFn: async () => {
      if (purchaseIds.length === 0) return {} as Record<string, PurchaseSupplierRef>;
      const map: Record<string, PurchaseSupplierRef> = {};
      for (let i = 0; i < purchaseIds.length; i += 100) {
        const batch = purchaseIds.slice(i, i + 100);
        const { data } = await supabase
          .from("purchases")
          .select("id, supplier_id, suppliers(name)")
          .in("id", batch);
        if (data) {
          for (const p of data) {
            map[p.id] = {
              name: (p.suppliers as any)?.name || "",
              supplierId: (p as any).supplier_id || null,
            };
          }
        }
      }
      return map;
    },
    enabled: purchaseIds.length > 0,
  });
}

const STORAGE_TYPE_LABELS: Record<string, string> = {
  fridge: "🌡️ Fridge",
  freezer: "❄️ Freezer",
  dry: "📦 Dry Storage",
};

interface StockRow {
  productId: string;
  name: string;
  displayName: string;
  supplierCode: string;
  supplierName: string;
  storageType: string;
  currentQty: number;
  totalValue: number;
  unit: string;
  avgCost: number;
  stockValue: number;
  supplierQty: number;
  supplierUnit: string;
  qtyKolli: number;
  unitCost: number;
  /** 3-level decomposition */
  bulkQty: number | null;
  bulkUnit: string | null;
  operationalQty: number | null;
  operationalUnit: string | null;
  measurementQty: number | null;
  measurementUnit: string | null;
  /** true = conversion chain resolved properly */
  conversionResolved: boolean;
  /** true = product has all required fields filled */
  setupComplete: boolean;
}

function StockSummaryTable({ filtered, onProductClick, onSetupClick }: { filtered: StockRow[]; onProductClick: (id: string, name: string) => void; onSetupClick: (productId: string) => void }) {
  const [expandedSuppliers, setExpandedSuppliers] = useState<Record<string, boolean>>({});

  const grouped = useMemo(() => {
    const map: Record<string, StockRow[]> = {};
    for (const row of filtered) {
      const key = row.supplierName || "Unknown Supplier";
      if (!map[key]) map[key] = [];
      map[key].push(row);
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);

  const toggleSupplier = (supplier: string) => {
    setExpandedSuppliers((prev) => ({ ...prev, [supplier]: !prev[supplier] }));
  };

  const formatQty = (val: number) => {
    if (val === 0) return "—";
    return val % 1 === 0 ? String(val) : val.toFixed(1);
  };

  return (
    <div className="rounded-md border overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
             <TableHead className="w-8"></TableHead>
             <TableHead>Product Code</TableHead>
             <TableHead>Product</TableHead>
             <TableHead>Display Name</TableHead>
             <TableHead>Storage</TableHead>
             <TableHead className="text-right">Bulk</TableHead>
             <TableHead className="text-right">Operational</TableHead>
             <TableHead className="text-right">Measurement</TableHead>
             <TableHead className="text-right">Unit Cost</TableHead>
             <TableHead className="text-right">Stock Value</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {grouped.map(([supplier, rows]) => {
            const isExpanded = expandedSuppliers[supplier] ?? false;
            const supplierValue = rows.reduce((s, r) => s + r.stockValue, 0);
            return (
              <React.Fragment key={`group-${supplier}`}>
                <TableRow
                  className="bg-muted/50 cursor-pointer hover:bg-muted/70"
                  onClick={() => toggleSupplier(supplier)}
                >
                   <TableCell colSpan={9} className="font-semibold text-sm py-2">
                     <span className="inline-flex items-center gap-2">
                       <ChevronDown className={cn("h-4 w-4 transition-transform", isExpanded && "rotate-180")} />
                       {supplier}
                       <Badge variant="outline" className="ml-2 text-xs font-normal">{rows.length} products</Badge>
                     </span>
                   </TableCell>
                   <TableCell className="text-right font-semibold text-sm py-2">
                     {supplierValue.toLocaleString("da-DK", { minimumFractionDigits: 2 })} DKK
                   </TableCell>
                </TableRow>
                {isExpanded && rows.map((row, idx) => (
                  <TableRow
                    key={`${row.productId}-${idx}`}
                    className={cn(
                      "cursor-pointer hover:bg-accent/50",
                      !row.setupComplete && "bg-destructive/10 hover:bg-destructive/15"
                    )}
                    onClick={() => onProductClick(row.productId, row.displayName || row.name)}
                  >
                    <TableCell className="pl-2">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        title="Edit in Product Master"
                        onClick={(e) => { e.stopPropagation(); onSetupClick(row.productId); }}
                      >
                        <Settings2 className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {row.supplierCode || <span className="italic">—</span>}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">{row.name}</TableCell>
                    <TableCell className="font-medium">
                      {row.displayName || (
                        <button
                          className="text-destructive italic text-xs underline underline-offset-2 hover:opacity-80"
                          onClick={(e) => { e.stopPropagation(); onSetupClick(row.productId); }}
                        >
                          ⚠ Setup needed
                        </button>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      {row.storageType ? STORAGE_TYPE_LABELS[row.storageType] || row.storageType : (
                        <button
                          className="text-destructive italic text-xs underline underline-offset-2 hover:opacity-80"
                          onClick={(e) => { e.stopPropagation(); onSetupClick(row.productId); }}
                        >
                          ⚠ Setup needed
                        </button>
                      )}
                    </TableCell>
                    <TableCell className={cn(
                      "text-right font-semibold text-sm",
                      row.bulkQty != null ? (row.conversionResolved ? "text-success" : "text-warning") : "text-muted-foreground"
                    )}>
                      {row.bulkQty != null ? `${formatNum(row.bulkQty)} ${row.bulkUnit}` : "—"}
                    </TableCell>
                    <TableCell className={cn(
                      "text-right font-semibold text-sm",
                      row.operationalQty != null ? (row.conversionResolved ? "text-success" : "text-warning") : "text-muted-foreground"
                    )}>
                      {row.operationalQty != null ? `${formatNum(row.operationalQty)} ${row.operationalUnit}` : "—"}
                    </TableCell>
                    <TableCell className={cn(
                      "text-right font-semibold text-sm",
                      row.measurementQty != null ? (row.conversionResolved ? "text-success" : "text-warning") : "text-muted-foreground"
                    )}>
                      {row.measurementQty != null ? `${formatNum(row.measurementQty)} ${row.measurementUnit}` : "—"}
                    </TableCell>
                     <TableCell className="text-right text-xs">{row.unitCost.toFixed(2)}</TableCell>
                     <TableCell className="text-right font-medium">
                       {row.stockValue.toLocaleString("da-DK", { minimumFractionDigits: 2 })} DKK
                     </TableCell>
                  </TableRow>
                ))}
              </React.Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export function StockDashboard() {
  const [searchParams] = useSearchParams();
  const scopedLocation = searchParams.get("location");

  const { data: locations = [] } = useLocationsNew();
  const { data: costCenters = [] } = useCostCenters();
  const { data: products = [] } = useProducts();

  const scopedCc = scopedLocation
    ? costCenters.find((cc) => {
        const a = normalizeDanish(cc.name);
        const b = normalizeDanish(scopedLocation);
        return a.includes(b) || b.includes(a);
      })
    : undefined;

  const [selectedLocationId, setSelectedLocationId] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<Date | undefined>(undefined);
  const [dateTo, setDateTo] = useState<Date | undefined>(undefined);
  const [ledgerProduct, setLedgerProduct] = useState<{ id: string; name: string } | null>(null);
  const [setupProductId, setSetupProductId] = useState<string | null>(null);
  const [stockFilter, setStockFilter] = useState("");
  const [stockSupplierFilter, setStockSupplierFilter] = useState<string>("all");
  const [movementTypeFilter, setMovementTypeFilter] = useState<string>("all");
  const [supplierCodeFilter, setSupplierCodeFilter] = useState<string>("all");
  const [showSetupNeeded, setShowSetupNeeded] = useState(false);
  const [stockStorageFilter, setStockStorageFilter] = useState<string>("all");
  const [stockRangeDays, setStockRangeDays] = useState<string>("all");
  const [recalculating, setRecalculating] = useState(false);
  const queryClient = useQueryClient();

  const handleRecalculate = useCallback(async () => {
    setRecalculating(true);
    try {
      const { data, error } = await supabase.rpc("recalculate_inventory_balances");
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ["inventory_movements_dashboard"] });
      const result = data as any;
      toast.success(`Balances recalculated for ${result?.recalculated_products || 0} products`);
    } catch (e: any) {
      toast.error("Recalculation failed: " + (e.message || "Unknown error"));
    } finally {
      setRecalculating(false);
    }
  }, [queryClient]);

  useEffect(() => {
    if (scopedLocation && locations.length > 0) {
      // Try exact match first, then normalized match
      const loc = locations.find((l) => l.name === scopedLocation)
        || locations.find((l) => normalizeDanish(l.name) === normalizeDanish(scopedLocation));
      if (loc) setSelectedLocationId(loc.id);
    } else if (scopedCc && locations.length > 0) {
      const loc = locations.find((l) => normalizeDanish(l.name) === normalizeDanish(scopedCc.name));
      if (loc) setSelectedLocationId(loc.id);
    }
  }, [scopedLocation, scopedCc, locations]);

  const selectedCcId = useMemo(() => {
    if (selectedLocationId === "all") return undefined;
    const locName = locations.find((l) => l.id === selectedLocationId)?.name;
    if (!locName) return undefined;
    // Match cost center by normalized name to handle ø/o differences
    return costCenters.find((cc) =>
      normalizeDanish(cc.name) === normalizeDanish(locName)
    )?.id;
  }, [selectedLocationId, locations, costCenters]);

  const { data: movements = [] } = useMovements(selectedCcId);
  const { data: purchaseSupplierMap = {} } = usePurchaseSupplierMap(movements);
  const { data: snapshots = [] } = useSnapshots(selectedLocationId !== "all" ? selectedLocationId : undefined);

  // Fetch location_products for the selected location so we can show zero-stock items
  const { data: locationProductIds = [] } = useQuery({
    queryKey: ["location_products_for_stock", selectedLocationId],
    queryFn: async () => {
      if (selectedLocationId === "all") return [];
      const { data, error } = await supabase
        .from("location_products")
        .select("product_id")
        .eq("location_id", selectedLocationId);
      if (error) throw error;
      return (data || []).map((r: any) => r.product_id as string);
    },
    enabled: selectedLocationId !== "all",
  });

  // Fetch supplier_product_map to resolve supplier names for products without movements
  const { data: supplierProductMapEntries = [] } = useQuery({
    queryKey: ["supplier_product_map_for_stock"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("supplier_product_map")
        .select("inventory_product_id, suppliers(name)");
      if (error) throw error;
      return (data || []) as Array<{ inventory_product_id: string; suppliers: { name: string } | null }>;
    },
  });

  // Build a map: product_id -> supplier name (from supplier_product_map)
  const productSupplierNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const entry of supplierProductMapEntries) {
      if (entry.suppliers?.name && !map[entry.inventory_product_id]) {
        map[entry.inventory_product_id] = entry.suppliers.name;
      }
    }
    return map;
  }, [supplierProductMapEntries]);

  // Fetch all pack conversions for decomposing stock into 3 levels
  const { data: allPackConversions = [] } = useQuery({
    queryKey: ["product_pack_conversions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("product_pack_conversions")
        .select("product_id, normalized_unit, base_unit, quantity_per_pack, supplier_id")
        .eq("is_active", true);
      if (error) throw error;
      return data || [];
    },
  });

  // Group pack conversions by product_id for quick lookup
  const packConversionsByProduct = useMemo(() => {
    const map: Record<string, PackConversionRow[]> = {};
    for (const c of allPackConversions) {
      if (!map[c.product_id]) map[c.product_id] = [];
      map[c.product_id].push(c as PackConversionRow);
    }
    return map;
  }, [allPackConversions]);

  // Group snapshots by date (latest first)
  const snapshotsByDate = useMemo(() => {
    const grouped: Record<string, Array<{
      productName: string;
      displayName: string;
      unit: string;
      restaurantQty: number;
      storageQty: number;
      totalQty: number;
      date: string;
    }>> = {};

    for (const snap of snapshots) {
      const d = snap.date;
      if (dateFrom && new Date(d) < dateFrom) continue;
      if (dateTo && new Date(d) > dateTo) continue;
      
      if (!grouped[d]) grouped[d] = [];
      const product = snap.products as any;
      grouped[d].push({
        productName: product?.name || "Unknown",
        displayName: product?.display_name || "",
        unit: product?.base_unit || "",
        restaurantQty: Number(snap.restaurant_qty || 0),
        storageQty: Number(snap.storage_qty || 0),
        totalQty: Number(snap.quantity || 0),
        date: d,
      });
    }

    return Object.entries(grouped)
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, items]) => ({ date, items: items.sort((a, b) => a.productName.localeCompare(b.productName)) }));
  }, [snapshots, dateFrom, dateTo]);

  // --- Stock Summary: aggregate movements per product, then decompose using unified 3-level engine ---
  const stockSummary = useMemo(() => {
    // Step 1: Aggregate raw movements per product (sum supplier_qty in supplier_unit, or qty)
    const productAgg: Record<string, {
      productId: string;
      name: string;
      displayName: string;
      supplierCode: string;
      supplierName: string;
      storageType: string;
      // We accumulate the original supplier quantities grouped by supplier_unit
      unitBuckets: Record<string, { qty: number; rawQty: number; value: number }>;
    }> = {};

    const rangeCutoff = stockRangeDays !== "all"
      ? subDays(new Date(), Number(stockRangeDays)).toISOString()
      : null;

    for (const mv of movements) {
      if (rangeCutoff && mv.created_at < rangeCutoff) continue;
      const product = products.find((p) => p.id === mv.product_id);
      if (!product) continue;

      const supplierRef = mv.reference_id ? purchaseSupplierMap[mv.reference_id] : undefined;
      const supplierName = supplierRef?.name || "";

      const key = `${supplierName}|${mv.product_id}`;
      if (!productAgg[key]) {
        productAgg[key] = {
          productId: product.id,
          name: product.name,
          displayName: product.display_name || "",
          supplierCode: (product as any).supplier_code || "",
          supplierName,
          storageType: (product as any).storage_type || "",
          unitBuckets: {},
        };
      }

      // Determine the unit to aggregate on
      const mvUnit = mv.supplier_unit || mv.units?.code || product.base_unit || "";
      const mvQty = mv.supplier_qty != null ? Number(mv.supplier_qty) : Number(mv.qty);
      const rawQty = Number(mv.qty);
      const value = rawQty * Number(mv.unit_cost || 0);

      if (!productAgg[key].unitBuckets[mvUnit]) {
        productAgg[key].unitBuckets[mvUnit] = { qty: 0, rawQty: 0, value: 0 };
      }
      productAgg[key].unitBuckets[mvUnit].qty += mvQty;
      productAgg[key].unitBuckets[mvUnit].rawQty += rawQty;
      productAgg[key].unitBuckets[mvUnit].value += value;
    }

    // Step 2: For each aggregated product, decompose total using the unified 3-level engine
    const results: StockRow[] = [];

    for (const agg of Object.values(productAgg)) {
      const productRef = products.find((p) => p.id === agg.productId);
      const conversions = packConversionsByProduct[agg.productId] || [];
      const analysis = analyseConversionChain(conversions);

      // Sum all unit buckets through decomposition to get consistent totals
      let totalBulk = 0, totalOp = 0, totalMeas = 0;
      let totalValue = 0, totalRawQty = 0;
      let hasBulk = false, hasOp = false, hasMeas = false;
      let resolved = validateConversionSetup(conversions, productRef?.base_unit || null).length === 0;

      for (const [unit, bucket] of Object.entries(agg.unitBuckets)) {
        const decomposed = decomposeToThreeLevels(bucket.qty, unit, conversions);

        // When decomposition fails (unrecognised unit) but chain exists,
        // treat raw qty as operational and derive bulk + measurement from chain multipliers.
        if (!decomposed.resolved && analysis.chain.length > 0) {
          const opQty = decomposed.operational?.qty ?? bucket.qty;
          if (!decomposed.bulk && analysis.bulkUnit && analysis.bulkToOperational) {
            decomposed.bulk = { qty: Number((opQty / analysis.bulkToOperational).toFixed(4)), unit: analysis.bulkUnit };
          }
          if (!decomposed.measurement && analysis.measurementUnit && analysis.operationalToMeasurement) {
            decomposed.measurement = { qty: Number((opQty * analysis.operationalToMeasurement).toFixed(4)), unit: analysis.measurementUnit };
          }
          if (!decomposed.operational && analysis.operationalUnit) {
            decomposed.operational = { qty: opQty, unit: analysis.operationalUnit };
          }
        }

        if (decomposed.bulk) { totalBulk += decomposed.bulk.qty; hasBulk = true; }
        if (decomposed.operational) { totalOp += decomposed.operational.qty; hasOp = true; }
        if (decomposed.measurement) { totalMeas += decomposed.measurement.qty; hasMeas = true; }
        if (!decomposed.resolved) resolved = false;
        totalValue += bucket.value;
        totalRawQty += bucket.rawQty;
      }

      // Determine the "primary" quantity for cost calculations
      // Use operational qty if available, otherwise measurement, otherwise bulk
      const primaryQty = hasOp ? totalOp : (hasMeas ? totalMeas : (hasBulk ? totalBulk : totalRawQty));

      results.push({
        productId: agg.productId,
        name: agg.name,
        displayName: agg.displayName,
        supplierCode: agg.supplierCode,
        supplierName: agg.supplierName,
        storageType: agg.storageType,
        currentQty: primaryQty,
        totalValue,
        unit: analysis.operationalUnit || analysis.measurementUnit || productRef?.base_unit || "",
        avgCost: totalRawQty > 0 ? totalValue / totalRawQty : 0,
        stockValue: totalValue,
        supplierQty: totalBulk || totalOp || totalMeas,
        supplierUnit: analysis.bulkUnit || analysis.operationalUnit || "",
        qtyKolli: totalBulk,
        unitCost: totalRawQty > 0 ? totalValue / totalRawQty : 0,
        bulkQty: hasBulk ? Number(totalBulk.toFixed(2)) : null,
        bulkUnit: analysis.bulkUnit || null,
        operationalQty: hasOp ? Number(totalOp.toFixed(2)) : null,
        operationalUnit: analysis.operationalUnit || null,
        measurementQty: hasMeas ? Number(totalMeas.toFixed(2)) : null,
        measurementUnit: analysis.measurementUnit || null,
        conversionResolved: resolved,
        setupComplete: !!(agg.displayName && agg.storageType && productRef?.base_unit && (productRef as any)?.category),
      });
    }

    // Step 3: Add zero-stock rows for location products not covered by movements
    const coveredProductIds = new Set(results.map((r) => r.productId));
    for (const pid of locationProductIds) {
      if (coveredProductIds.has(pid)) continue;
      const product = products.find((p) => p.id === pid);
      if (!product) continue;
      if (!product.is_active) continue;

      const conversions = packConversionsByProduct[pid] || [];
      const analysis = analyseConversionChain(conversions);
      const supplierName = productSupplierNameMap[pid] || "";

      results.push({
        productId: pid,
        name: product.name,
        displayName: product.display_name || "",
        supplierCode: (product as any).supplier_code || "",
        supplierName,
        storageType: (product as any).storage_type || "",
        currentQty: 0,
        totalValue: 0,
        unit: analysis.operationalUnit || analysis.measurementUnit || product.base_unit || "",
        avgCost: 0,
        stockValue: 0,
        supplierQty: 0,
        supplierUnit: analysis.bulkUnit || analysis.operationalUnit || "",
        qtyKolli: 0,
        unitCost: 0,
        bulkQty: null,
        bulkUnit: analysis.bulkUnit || null,
        operationalQty: null,
        operationalUnit: analysis.operationalUnit || null,
        measurementQty: null,
        measurementUnit: analysis.measurementUnit || null,
        conversionResolved: validateConversionSetup(conversions, product.base_unit || null).length === 0,
        setupComplete: !!(product.display_name && (product as any).storage_type && product.base_unit && product.category),
      });
    }

    return results.sort((a, b) => {
      const sc = a.supplierName.localeCompare(b.supplierName);
      if (sc !== 0) return sc;
      return a.name.localeCompare(b.name);
    });
  }, [movements, products, purchaseSupplierMap, stockRangeDays, packConversionsByProduct, locationProductIds, productSupplierNameMap]);

  // --- Collect unique supplier names and movement types for filters ---
  const { uniqueSupplierNames, uniqueMovementTypes } = useMemo(() => {
    const names = new Set<string>();
    const types = new Set<string>();
    for (const mv of movements) {
      types.add(mv.movement_type);
      const supplierName = mv.reference_id ? (purchaseSupplierMap[mv.reference_id]?.name || "") : "";
      if (supplierName) names.add(supplierName);
    }
    return {
      uniqueSupplierNames: Array.from(names).sort(),
      uniqueMovementTypes: Array.from(types).sort(),
    };
  }, [movements, purchaseSupplierMap]);

  // --- Movements grouped by date for the date-breakdown table ---
  const dateBreakdown = useMemo(() => {
    const grouped: Record<string, Record<string, { qty: number; cost: number; unit: string; supplierQty: number | null; supplierUnit: string | null; type: string; supplierCode: string; supplierName: string }>> = {};

    for (const mv of movements) {
      const product = products.find((p) => p.id === mv.product_id);
      if (!product) continue;
      const mvDate = format(new Date(mv.created_at), "yyyy-MM-dd");

      // Apply date filter
      if (dateFrom && new Date(mvDate) < dateFrom) continue;
      if (dateTo && new Date(mvDate) > dateTo) continue;

      // Apply type filter
      if (movementTypeFilter !== "all" && mv.movement_type !== movementTypeFilter) continue;

      // Apply supplier name filter
      const supplierName = mv.reference_id ? (purchaseSupplierMap[mv.reference_id]?.name || "") : "";
      if (supplierCodeFilter !== "all" && supplierName !== supplierCodeFilter) continue;

      const prodCode = (product as any)?.supplier_code || "";

      if (!grouped[mvDate]) grouped[mvDate] = {};
      const key = mv.product_id;
      const unitCode = mv.units?.code || product.base_unit || "";

      if (!grouped[mvDate][key]) {
        grouped[mvDate][key] = { qty: 0, cost: 0, unit: unitCode, supplierQty: null, supplierUnit: null, type: mv.movement_type, supplierCode: prodCode, supplierName };
      }
      grouped[mvDate][key].qty += Number(mv.qty);
      grouped[mvDate][key].cost += Number(mv.qty) * Number(mv.unit_cost || 0);
      if (mv.supplier_qty != null) {
        grouped[mvDate][key].supplierQty = (grouped[mvDate][key].supplierQty || 0) + Number(mv.supplier_qty);
        grouped[mvDate][key].supplierUnit = mv.supplier_unit;
      }
    }

    return Object.entries(grouped)
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, prods]) => ({
        date,
        items: Object.entries(prods).map(([productId, data]) => {
          const product = products.find((p) => p.id === productId);
          return {
            productId,
            name: product?.display_name || product?.name || "Unknown",
            ...data,
          };
        }).sort((a, b) => a.name.localeCompare(b.name)),
      }));
  }, [movements, products, dateFrom, dateTo, movementTypeFilter, supplierCodeFilter, purchaseSupplierMap]);

  // --- Full movement log (filtered) ---
  const filteredMovements = useMemo(() => {
    return [...movements]
      .filter((mv) => {
        const d = new Date(mv.created_at);
        if (dateFrom && d < dateFrom) return false;
        if (dateTo && d > dateTo) return false;
        return true;
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [movements, dateFrom, dateTo]);

  const totalStockValue = stockSummary.reduce((sum, s) => sum + s.stockValue, 0);
  const healthCheck = useMemo(() => {
    const missingConversions = stockSummary.filter((r) => !r.conversionResolved && Math.abs(r.currentQty) > 0.0001);
    const incompleteSetup = stockSummary.filter((r) => !r.setupComplete);
    const suspicious = stockSummary.filter((r) => {
      if (Math.abs(r.stockValue) < 0.0001 && Math.abs(r.currentQty) < 0.0001) return false;
      if (r.unitCost <= 0 && r.currentQty > 0.0001) return true;
      if (r.currentQty < -0.1) return true;
      return false;
    });

    return {
      missingConversions,
      incompleteSetup,
      suspicious,
      totalIssues: missingConversions.length + incompleteSetup.length + suspicious.length,
      isAllClear: missingConversions.length === 0 && incompleteSetup.length === 0 && suspicious.length === 0,
    };
  }, [stockSummary]);
  const isScoped = !!scopedLocation;

  return (
    <div className="space-y-4">
      {/* Filters */}
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <Package className="h-5 w-5 text-primary" />
            Stock Dashboard{isScoped ? ` — ${scopedLocation}` : ""}
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleRecalculate}
              disabled={recalculating}
              title="Recalculate all inventory balances from raw movements using current pack conversions"
            >
              {recalculating ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <RefreshCw className="h-4 w-4 mr-1" />}
              Recalculate
            </Button>
            {!isScoped && (
              <Select value={selectedLocationId} onValueChange={setSelectedLocationId}>
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="All locations" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Locations</SelectItem>
                  {locations.map((l) => (
                    <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <DatePickerButton label="From" date={dateFrom} onSelect={setDateFrom} />
            <DatePickerButton label="To" date={dateTo} onSelect={setDateTo} />
          </div>
        </CardHeader>
      </Card>

      {/* Section A — Stock Summary */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-primary" />
              Current Stock Summary
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={stockRangeDays} onValueChange={setStockRangeDays}>
                <SelectTrigger className="w-36 h-9 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Time</SelectItem>
                  <SelectItem value="7">Last 7 days</SelectItem>
                  <SelectItem value="30">Last 30 days</SelectItem>
                  <SelectItem value="90">Last 90 days</SelectItem>
                  <SelectItem value="180">Last 180 days</SelectItem>
                </SelectContent>
              </Select>
              <Select value={stockSupplierFilter} onValueChange={setStockSupplierFilter}>
                <SelectTrigger className="w-44 h-9 text-sm">
                  <SelectValue placeholder="All Suppliers" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Suppliers</SelectItem>
                  {Array.from(new Set(stockSummary.map((r) => r.supplierName).filter(Boolean))).sort().map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={stockStorageFilter} onValueChange={setStockStorageFilter}>
                <SelectTrigger className="w-40 h-9 text-sm">
                  <SelectValue placeholder="All Storage" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Storage</SelectItem>
                  <SelectItem value="fridge">🌡️ Fridge</SelectItem>
                  <SelectItem value="freezer">❄️ Freezer</SelectItem>
                  <SelectItem value="dry">📦 Dry Storage</SelectItem>
                  <SelectItem value="none">⚠️ Not Assigned</SelectItem>
                </SelectContent>
              </Select>
              <div className="relative w-full sm:w-56">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Filter products..."
                  value={stockFilter}
                  onChange={(e) => setStockFilter(e.target.value)}
                  className="pl-9 h-9 text-sm"
                />
              </div>
              {(() => {
                const setupCount = stockSummary.filter((r) => !r.setupComplete).length;
                return setupCount > 0 ? (
                  <Button
                    variant={showSetupNeeded ? "destructive" : "outline"}
                    size="sm"
                    className="h-9 text-sm"
                    onClick={() => setShowSetupNeeded((v) => !v)}
                  >
                    ⚠️ Setup ({setupCount})
                  </Button>
                ) : null;
              })()}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {stockSummary.length === 0 ? (
            <p className="text-sm text-muted-foreground">No stock data yet. Upload an invoice to get started.</p>
          ) : (
            <>
              {(() => {
                const q = stockFilter.toLowerCase();
                let filtered = stockSummary;
                if (stockSupplierFilter !== "all") {
                  filtered = filtered.filter((row) => row.supplierName === stockSupplierFilter);
                }
                if (stockStorageFilter === "none") {
                  filtered = filtered.filter((row) => !row.storageType);
                } else if (stockStorageFilter !== "all") {
                  filtered = filtered.filter((row) => row.storageType === stockStorageFilter);
                }
                if (showSetupNeeded) {
                  filtered = filtered.filter((row) => !row.setupComplete);
                }
                if (q) {
                  filtered = filtered.filter((row) =>
                    row.name.toLowerCase().includes(q) ||
                    row.displayName.toLowerCase().includes(q) ||
                    row.supplierCode.toLowerCase().includes(q) ||
                    row.supplierName.toLowerCase().includes(q)
                  );
                }

                const filteredTotal = filtered.reduce((s, r) => s + r.stockValue, 0);
                const locName = locations.find((l) => l.id === selectedLocationId)?.name || scopedLocation || "All";

                return (
                  <>
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <Badge variant="secondary" className="text-sm font-semibold">
                        Total Stock Value: {filteredTotal.toLocaleString("da-DK", { minimumFractionDigits: 2 })} DKK
                      </Badge>
                      <div className="ml-auto flex gap-2">
                        <Button variant="outline" size="sm" onClick={() => exportStockToCSV(filtered, locName)}>
                          <Download className="h-4 w-4 mr-1" /> CSV
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => exportStockToPDF(filtered, locName, filteredTotal)}>
                          <FileText className="h-4 w-4 mr-1" /> Print / PDF
                        </Button>
                      </div>
                    </div>

                    {filtered.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-4 text-center">No products match "{stockFilter}"</p>
                    ) : (
                      <StockSummaryTable
                        filtered={filtered}
                        onProductClick={(id, name) => setLedgerProduct({ id, name })}
                        onSetupClick={(productId) => setSetupProductId(productId)}
                      />
                    )}
                  </>
                );
              })()}
            </>
          )}
        </CardContent>
      </Card>

      {/* Section B — Physical Counts */}
      {snapshotsByDate.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-primary" />
              Physical Stock Counts
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Shop</TableHead>
                    <TableHead className="text-right">Storage</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Unit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {snapshotsByDate.map(({ date, items }) =>
                    items.map((item, idx) => (
                      <TableRow key={`${date}-${item.productName}-${idx}`}>
                        {idx === 0 ? (
                          <TableCell rowSpan={items.length} className="font-semibold text-sm whitespace-nowrap align-top border-r">
                            {format(new Date(date), "dd-MM-yyyy")}
                          </TableCell>
                        ) : null}
                        <TableCell className="font-medium text-sm">
                          {item.displayName || item.productName}
                        </TableCell>
                        <TableCell className="text-right">{item.restaurantQty > 0 ? item.restaurantQty : "—"}</TableCell>
                        <TableCell className="text-right">{item.storageQty > 0 ? item.storageQty : "—"}</TableCell>
                        <TableCell className="text-right font-semibold">{item.totalQty}</TableCell>
                        <TableCell className="text-xs">{item.unit}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Section C — Movements by Date (each date collapsible) */}
      {dateBreakdown.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <span>📅 Movements by Date</span>
                <Badge variant="outline" className="text-xs font-normal">{dateBreakdown.length} days</Badge>
              </CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={supplierCodeFilter} onValueChange={setSupplierCodeFilter}>
                  <SelectTrigger className="w-44 h-8 text-xs">
                    <SelectValue placeholder="Supplier" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Suppliers</SelectItem>
                    {uniqueSupplierNames.map((name) => (
                      <SelectItem key={name} value={name}>{name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={movementTypeFilter} onValueChange={setMovementTypeFilter}>
                  <SelectTrigger className="w-36 h-8 text-xs">
                    <SelectValue placeholder="Type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    {uniqueMovementTypes.map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-1">
            {dateBreakdown.map(({ date, items }) => {
              const dayTotal = items.reduce((s, i) => s + (i.cost > 0 ? i.cost : 0), 0);
              return (
                <Collapsible key={date}>
                  <CollapsibleTrigger asChild>
                    <div className="flex items-center justify-between px-3 py-2.5 rounded-md border cursor-pointer hover:bg-accent/40 transition-colors">
                      <div className="flex items-center gap-3">
                        <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform [[data-state=open]>&]:rotate-180" />
                        <span className="font-semibold text-sm">{format(new Date(date), "dd-MM-yyyy")}</span>
                        <Badge variant="outline" className="text-xs font-normal">{items.length} items</Badge>
                      </div>
                      {dayTotal > 0 && (
                        <span className="text-sm font-medium text-muted-foreground">
                          {dayTotal.toLocaleString("da-DK", { minimumFractionDigits: 2 })} DKK
                        </span>
                      )}
                    </div>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="rounded-md border mt-1 overflow-x-auto">
                      <Table>
                        <TableHeader>
                           <TableRow>
                            <TableHead>Product Code</TableHead>
                            <TableHead>Product</TableHead>
                            <TableHead>Supplier</TableHead>
                            <TableHead>Type</TableHead>
                            <TableHead className="text-right">Qty</TableHead>
                            <TableHead>Unit</TableHead>
                            <TableHead className="text-right">Total Cost</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {items.map((item) => (
                            <TableRow key={`${date}-${item.productId}`}>
                              <TableCell className="font-mono text-xs text-muted-foreground">
                                {item.supplierCode || <span className="italic">—</span>}
                              </TableCell>
                              <TableCell
                                className="font-medium text-sm cursor-pointer text-primary hover:underline"
                                onClick={() => setLedgerProduct({ id: item.productId, name: item.name })}
                              >{item.name}</TableCell>
                              <TableCell className="text-sm">
                                {item.supplierName || <span className="text-muted-foreground italic text-xs">—</span>}
                              </TableCell>
                              <TableCell>
                                <Badge variant={item.type === "purchase" ? "default" : "secondary"} className="text-xs">
                                  {item.type}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right">
                                {item.supplierQty != null ? (
                                  <span>
                                    {item.supplierQty} <span className="text-muted-foreground text-xs">({item.supplierUnit})</span>
                                  </span>
                                ) : (
                                  <span className={item.qty >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}>
                                    {item.qty >= 0 ? "+" : ""}{item.qty.toFixed(1)}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="text-xs">{item.unit}</TableCell>
                              <TableCell className="text-right font-medium text-sm">
                                {item.cost > 0 ? `${item.cost.toLocaleString("da-DK", { minimumFractionDigits: 2 })} DKK` : "—"}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Section D — Full Movement Log (collapsible) */}
      {filteredMovements.length > 0 && (
        <Collapsible>
          <Card>
            <CollapsibleTrigger asChild>
              <CardHeader className="pb-3 cursor-pointer hover:bg-accent/30 transition-colors rounded-t-lg">
                <CardTitle className="text-base flex items-center justify-between">
                  <span>📋 Movement Log</span>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-xs font-normal">{filteredMovements.length} entries</Badge>
                    <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform [[data-state=open]>&]:rotate-180" />
                  </div>
                </CardTitle>
              </CardHeader>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <CardContent>
                <div className="rounded-md border overflow-x-auto">
                  <Table>
                     <TableHeader>
                      <TableRow>
                        <TableHead>Product Code</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Product</TableHead>
                        <TableHead>Supplier</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        <TableHead>Unit</TableHead>
                        <TableHead className="text-right">Unit Cost</TableHead>
                        <TableHead className="text-right">Total Cost</TableHead>
                        <TableHead>Source</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredMovements.slice(0, 200).map((mv) => {
                        const product = products.find((p) => p.id === mv.product_id);
                        const unitCode = mv.units?.code || "pcs";
                        const totalCost = Number(mv.qty) * Number(mv.unit_cost || 0);
                        const supplierName = mv.reference_id ? (purchaseSupplierMap[mv.reference_id]?.name || "") : "";
                        return (
                          <TableRow key={mv.id}>
                            <TableCell className="font-mono text-xs text-muted-foreground">
                              {(product as any)?.supplier_code || <span className="italic">—</span>}
                            </TableCell>
                            <TableCell className="text-xs whitespace-nowrap">
                              {format(new Date(mv.created_at), "dd-MM-yyyy")}
                            </TableCell>
                            <TableCell className="font-medium text-sm">
                              {product?.display_name || product?.name || "Unknown"}
                            </TableCell>
                            <TableCell className="text-sm">
                              {supplierName || <span className="text-muted-foreground italic text-xs">—</span>}
                            </TableCell>
                            <TableCell>
                              <Badge variant={mv.movement_type === "purchase" ? "default" : "secondary"} className="text-xs">
                                {mv.movement_type}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              {mv.supplier_qty != null ? (
                                <span>{Number(mv.supplier_qty)} <span className="text-muted-foreground text-xs">({mv.supplier_unit})</span></span>
                              ) : (
                                <span className={Number(mv.qty) >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}>
                                  {Number(mv.qty) >= 0 ? "+" : ""}{Number(mv.qty).toFixed(1)}
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-xs">{unitCode}</TableCell>
                            <TableCell className="text-right text-xs">
                              {mv.unit_cost != null ? Number(mv.unit_cost).toFixed(2) : "—"}
                            </TableCell>
                            <TableCell className="text-right font-medium text-sm">
                              {totalCost > 0 ? `${totalCost.toLocaleString("da-DK", { minimumFractionDigits: 2 })} DKK` : "—"}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {mv.reference_type || "—"}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                {filteredMovements.length > 200 && (
                  <p className="text-xs text-muted-foreground mt-2">Showing latest 200 of {filteredMovements.length} movements</p>
                )}
              </CardContent>
            </CollapsibleContent>
          </Card>
        </Collapsible>
      )}

      {/* Section E — Inventory Health Check */}
      {stockSummary.length > 0 && (
        <Collapsible>
          <Card>
            <CollapsibleTrigger asChild>
              <CardHeader className="pb-3 cursor-pointer hover:bg-accent/30 transition-colors rounded-t-lg">
                <CardTitle className="text-base flex items-center justify-between">
                  <span>🔍 Inventory Health Check</span>
                  <div className="flex items-center gap-2">
                    {(() => {
                      return healthCheck.totalIssues > 0 ? (
                        <Badge variant="destructive" className="text-xs">{healthCheck.totalIssues} issues</Badge>
                      ) : (
                        <Badge variant="secondary" className="text-xs">✓ All clear</Badge>
                      );
                    })()}
                    <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform [[data-state=open]>&]:rotate-180" />
                  </div>
                </CardTitle>
              </CardHeader>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <CardContent className="space-y-4">
                {/* Missing conversions */}
                {(() => {
                  const missingConv = healthCheck.missingConversions;
                  if (missingConv.length === 0) return null;
                  return (
                    <div className="rounded-lg border border-destructive/50 bg-destructive/5 p-4">
                      <p className="text-sm font-semibold text-destructive mb-2">
                        ❌ Missing Packaging Conversions ({missingConv.length})
                      </p>
                      <p className="text-xs text-muted-foreground mb-3">
                        These products are purchased in supplier units but have no conversion to base units. Stock quantities may be wrong.
                      </p>
                      <div className="rounded-md border overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Product</TableHead>
                              <TableHead>Supplier</TableHead>
                              <TableHead className="text-right">Current Qty</TableHead>
                              <TableHead>Unit</TableHead>
                              <TableHead className="w-20"></TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {missingConv.slice(0, 10).map((row, idx) => (
                              <TableRow key={`mc-${idx}`}>
                                <TableCell className="font-medium text-sm">{row.displayName || row.name}</TableCell>
                                <TableCell className="text-sm text-muted-foreground">{row.supplierName}</TableCell>
                                <TableCell className="text-right font-mono">{row.currentQty.toFixed(1)}</TableCell>
                                <TableCell className="text-xs">{row.unit}</TableCell>
                                <TableCell>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-xs"
                                    onClick={() => setSetupProductId(row.productId)}
                                  >
                                    Fix
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                      {missingConv.length > 10 && <p className="text-xs text-muted-foreground mt-2">…and {missingConv.length - 10} more</p>}
                    </div>
                  );
                })()}

                {/* Incomplete product setup */}
                {(() => {
                  const incomplete = healthCheck.incompleteSetup;
                  if (incomplete.length === 0) return null;
                  return (
                    <div className="rounded-lg border border-yellow-500/50 bg-yellow-500/5 p-4">
                      <p className="text-sm font-semibold text-yellow-700 dark:text-yellow-400 mb-2">
                        ⚠️ Incomplete Product Setup ({incomplete.length})
                      </p>
                      <p className="text-xs text-muted-foreground mb-3">
                        Products missing Display Name, Storage Type, Base Unit, or Category.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {incomplete.slice(0, 8).map((row, idx) => (
                          <Badge
                            key={`inc-${idx}`}
                            variant="outline"
                            className="cursor-pointer hover:bg-accent text-xs"
                            onClick={() => setSetupProductId(row.productId)}
                          >
                            {row.displayName || row.name}
                          </Badge>
                        ))}
                        {incomplete.length > 8 && (
                          <Badge variant="outline" className="text-xs text-muted-foreground">+{incomplete.length - 8} more</Badge>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Suspicious unit costs */}
                {(() => {
                  const suspicious = healthCheck.suspicious;
                  if (suspicious.length === 0) return null;
                  return (
                    <div className="rounded-lg border border-orange-500/50 bg-orange-500/5 p-4">
                      <p className="text-sm font-semibold text-orange-700 dark:text-orange-400 mb-2">
                        🔍 Suspicious Stock Data ({suspicious.length})
                      </p>
                      <p className="text-xs text-muted-foreground mb-3">
                        Products with zero unit cost, or negative stock balances that need investigation.
                      </p>
                      <div className="rounded-md border overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Product</TableHead>
                              <TableHead>Supplier</TableHead>
                              <TableHead className="text-right">Qty</TableHead>
                              <TableHead className="text-right">Unit Cost</TableHead>
                              <TableHead>Issue</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {suspicious.slice(0, 10).map((row, idx) => (
                              <TableRow key={`sus-${idx}`}>
                                <TableCell
                                  className="font-medium text-sm cursor-pointer text-primary hover:underline"
                                  onClick={() => setLedgerProduct({ id: row.productId, name: row.displayName || row.name })}
                                >
                                  {row.displayName || row.name}
                                </TableCell>
                                <TableCell className="text-sm text-muted-foreground">{row.supplierName}</TableCell>
                                <TableCell className={cn("text-right font-mono", row.currentQty < 0 && "text-destructive font-bold")}>
                                  {row.currentQty.toFixed(1)}
                                </TableCell>
                                <TableCell className="text-right font-mono">{row.unitCost.toFixed(2)}</TableCell>
                                <TableCell>
                                  <Badge variant="destructive" className="text-[10px]">
                                    {row.currentQty < -0.1 ? "Negative stock" : "Zero cost"}
                                  </Badge>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  );
                })()}

                {/* All clear */}
                {healthCheck.isAllClear && (
                  <div className="rounded-lg border border-green-500/50 bg-green-500/5 p-4 text-center">
                    <p className="text-sm font-semibold text-green-700 dark:text-green-400">
                      ✅ All products have valid conversions, complete setup, and consistent pricing
                    </p>
                  </div>
                )}
              </CardContent>
            </CollapsibleContent>
          </Card>
        </Collapsible>
      )}

      {/* Product Ledger Dialog */}
      {ledgerProduct && (
        <ProductLedgerDialog
          open={!!ledgerProduct}
          onOpenChange={(open) => !open && setLedgerProduct(null)}
          productId={ledgerProduct.id}
          productName={ledgerProduct.name}
          locationId={selectedCcId}
        />
      )}

      {/* Product Setup Dialog */}
      <ProductSetupDialog
        productId={setupProductId}
        open={!!setupProductId}
        onOpenChange={(open) => { if (!open) setSetupProductId(null); }}
      />
    </div>
  );
}

function DatePickerButton({
  label,
  date,
  onSelect,
}: {
  label: string;
  date: Date | undefined;
  onSelect: (d: Date | undefined) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn("gap-1 text-xs", !date && "text-muted-foreground")}
        >
          <CalendarIcon className="h-3.5 w-3.5" />
          {date ? `${label}: ${format(date, "dd-MM-yyyy")}` : label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={date}
          onSelect={onSelect}
          initialFocus
          className={cn("p-3 pointer-events-auto")}
        />
        {date && (
          <div className="p-2 border-t">
            <Button variant="ghost" size="sm" className="w-full text-xs" onClick={() => onSelect(undefined)}>
              Clear
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
