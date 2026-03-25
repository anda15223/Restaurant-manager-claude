import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface PurchaseAllocation {
  purchase_id: string;
  cost_center_id: string;
  cost_center_name: string;
  net_amount: number;
  vat_amount: number;
}

/**
 * Fetches aggregated cost-center allocations for all purchases.
 * Groups non-VAT line items by (purchase_id, cost_center_id) and
 * pairs them with the matching VAT line items.
 */
export function usePurchaseAllocations(purchaseIds: string[]) {
  return useQuery({
    queryKey: ["purchase-allocations", purchaseIds],
    enabled: purchaseIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_line_items")
        .select("purchase_id, cost_center_id, total_price, is_vat, cost_centers(name)")
        .in("purchase_id", purchaseIds);

      if (error) throw error;

      // Group by purchase_id → cost_center_id
      const map = new Map<string, Map<string, { net: number; vat: number; name: string }>>();

      for (const row of data || []) {
        if (!row.cost_center_id) continue;
        const ccName = (row as any).cost_centers?.name || "Unknown";

        if (!map.has(row.purchase_id)) map.set(row.purchase_id, new Map());
        const pMap = map.get(row.purchase_id)!;

        if (!pMap.has(row.cost_center_id)) {
          pMap.set(row.cost_center_id, { net: 0, vat: 0, name: ccName });
        }

        const entry = pMap.get(row.cost_center_id)!;
        if (row.is_vat) {
          entry.vat += row.total_price || 0;
        } else {
          entry.net += row.total_price || 0;
        }
      }

      // Flatten to array
      const result: Record<string, PurchaseAllocation[]> = {};
      for (const [purchaseId, ccMap] of map) {
        result[purchaseId] = [];
        for (const [ccId, vals] of ccMap) {
          result[purchaseId].push({
            purchase_id: purchaseId,
            cost_center_id: ccId,
            cost_center_name: vals.name,
            net_amount: vals.net,
            vat_amount: vals.vat,
          });
        }
        // Sort by name
        result[purchaseId].sort((a, b) => a.cost_center_name.localeCompare(b.cost_center_name));
      }

      return result;
    },
    staleTime: 30_000,
  });
}
