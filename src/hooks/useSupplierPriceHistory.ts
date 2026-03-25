import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface PriceHistoryEntry {
  product_id: string;
  supplier_product_code: string | null;
  unit: string | null;
  unit_price: number;
  quantity: number | null;
  invoice_date: string;
  /** Average price over all history for this product/supplier */
  avg_price?: number;
  /** Most recent price */
  last_price?: number;
  /** How many times we've seen this product from this supplier */
  occurrence_count?: number;
}

export interface PriceStats {
  avg_price: number;
  last_price: number;
  min_price: number;
  max_price: number;
  typical_unit: string | null;
  typical_qty: number | null;
  occurrence_count: number;
}

/**
 * Fetches aggregated price statistics per product for a given supplier.
 * Used to show "typical price" suggestions and flag outliers in the review UI.
 */
export function useSupplierPriceStats(supplierId: string | null) {
  return useQuery({
    queryKey: ["supplier-price-stats", supplierId],
    enabled: !!supplierId,
    staleTime: 60_000,
    queryFn: async () => {
      if (!supplierId) return {};

      const { data, error } = await supabase
        .from("supplier_price_history")
        .select("product_id, supplier_product_code, unit, unit_price, quantity, invoice_date")
        .eq("supplier_id", supplierId)
        .order("invoice_date", { ascending: false });

      if (error) throw error;

      // Group by product_id to compute stats
      const byProduct = new Map<string, PriceHistoryEntry[]>();
      const byCode = new Map<string, PriceHistoryEntry[]>();

      for (const row of data || []) {
        const pid = row.product_id;
        if (!byProduct.has(pid)) byProduct.set(pid, []);
        byProduct.get(pid)!.push(row as PriceHistoryEntry);

        if (row.supplier_product_code) {
          const code = row.supplier_product_code;
          if (!byCode.has(code)) byCode.set(code, []);
          byCode.get(code)!.push(row as PriceHistoryEntry);
        }
      }

      const stats: Record<string, PriceStats> = {};
      const codeStats: Record<string, PriceStats> = {};

      const computeStats = (entries: PriceHistoryEntry[]): PriceStats => {
        const prices = entries.map((e) => e.unit_price).filter((p) => p > 0);
        const avg = prices.length > 0 ? prices.reduce((a, b) => a + b, 0) / prices.length : 0;
        const min = prices.length > 0 ? Math.min(...prices) : 0;
        const max = prices.length > 0 ? Math.max(...prices) : 0;
        // Most common unit
        const unitCounts = new Map<string, number>();
        entries.forEach((e) => {
          if (e.unit) unitCounts.set(e.unit, (unitCounts.get(e.unit) || 0) + 1);
        });
        let typicalUnit: string | null = null;
        let maxCount = 0;
        unitCounts.forEach((count, unit) => {
          if (count > maxCount) { typicalUnit = unit; maxCount = count; }
        });
        // Most common qty
        const qtyCounts = new Map<number, number>();
        entries.forEach((e) => {
          if (e.quantity) qtyCounts.set(e.quantity, (qtyCounts.get(e.quantity) || 0) + 1);
        });
        let typicalQty: number | null = null;
        maxCount = 0;
        qtyCounts.forEach((count, qty) => {
          if (count > maxCount) { typicalQty = qty; maxCount = count; }
        });

        return {
          avg_price: Math.round(avg * 100) / 100,
          last_price: prices[0] || 0,
          min_price: Math.round(min * 100) / 100,
          max_price: Math.round(max * 100) / 100,
          typical_unit: typicalUnit,
          typical_qty: typicalQty,
          occurrence_count: entries.length,
        };
      };

      for (const [pid, entries] of byProduct) {
        stats[pid] = computeStats(entries);
      }
      for (const [code, entries] of byCode) {
        codeStats[code] = computeStats(entries);
      }

      return { byProductId: stats, byCode: codeStats };
    },
  });
}

/**
 * Save price history entries after invoice confirmation.
 */
export async function savePriceHistory(
  supplierId: string,
  purchaseId: string,
  invoiceDate: string,
  lines: Array<{
    product_id: string;
    supplier_product_code?: string | null;
    unit?: string | null;
    quantity?: number | null;
    unit_price: number;
    total_price?: number | null;
    normalized_unit_cost?: number | null;
    normalized_qty?: number | null;
    normalized_unit?: string | null;
  }>
) {
  if (lines.length === 0) return;

  const inserts = lines
    .filter((li) => li.unit_price > 0)
    .map((li) => ({
      supplier_id: supplierId,
      product_id: li.product_id,
      supplier_product_code: li.supplier_product_code || null,
      unit: li.unit || null,
      quantity: li.quantity || null,
      unit_price: li.unit_price,
      total_price: li.total_price || null,
      invoice_date: invoiceDate,
      purchase_id: purchaseId,
      normalized_unit_cost: li.normalized_unit_cost || null,
      normalized_qty: li.normalized_qty || null,
      normalized_unit: li.normalized_unit || null,
    }));

  if (inserts.length > 0) {
    const { error } = await supabase.from("supplier_price_history").insert(inserts);
    if (error) {
      console.warn("Failed to save price history:", error);
    } else {
      console.log(`Saved ${inserts.length} price history entries for learning`);
    }
  }
}
