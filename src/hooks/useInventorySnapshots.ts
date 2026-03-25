import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export interface InventorySnapshot {
  id: string;
  location_id: string;
  product_id: string;
  quantity: number;
  storage_qty: number | null;
  restaurant_qty: number | null;
  counted_by: string | null;
  date: string;
  created_at: string;
  products?: { name: string } | null;
  locations?: { name: string } | null;
}

export function useInventorySnapshots(locationId?: string, date?: string) {
  return useQuery({
    queryKey: ["inventory_snapshots", locationId, date],
    queryFn: async () => {
      let query = supabase
        .from("inventory_snapshots")
        .select("*, products(name), locations(name)")
        .order("created_at", { ascending: false });
      if (locationId) query = query.eq("location_id", locationId);
      if (date) query = query.eq("date", date);
      const { data, error } = await query;
      if (error) throw error;
      return data as InventorySnapshot[];
    },
  });
}

export function useUpsertInventorySnapshot() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (params: {
      location_id: string;
      product_id: string;
      date: string;
      zone: "shop" | "storage";
      qty: number;
    }) => {
      const { error } = await supabase.rpc("upsert_inventory_snapshot", {
        _location_id: params.location_id,
        _product_id: params.product_id,
        _date: params.date,
        _zone: params.zone,
        _qty: params.qty,
        _counted_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inventory_snapshots"] }),
  });
}

// Keep legacy hook for backwards compatibility
export function useCreateInventorySnapshot() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (snapshot: {
      location_id: string;
      product_id: string;
      quantity: number;
      date?: string;
      storage_qty?: number;
      restaurant_qty?: number;
    }) => {
      const { data, error } = await supabase
        .from("inventory_snapshots")
        .insert({ ...snapshot, counted_by: user?.id })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inventory_snapshots"] }),
  });
}
