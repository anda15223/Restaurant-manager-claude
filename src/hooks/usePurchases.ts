import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export const PURCHASE_CATEGORIES = [
  "Fish", "Buns", "Packaging", "Oil", "Cleaning",
  "Beverages", "Condiments", "Produce", "Equipment", "Other",
] as const;

export type PurchaseCategory = (typeof PURCHASE_CATEGORIES)[number];

export interface Purchase {
  id: string;
  supplier_id: string;
  location: string;
  invoice_date: string;
  invoice_number: string | null;
  payment_date: string | null;
  total_amount: number;
  vat_amount: number | null;
  category: string;
  status: string;
  notes: string | null;
  attachment_url: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  suppliers?: { name: string } | null;
}

export interface PurchaseInsert {
  supplier_id: string;
  location: string;
  invoice_date: string;
  total_amount: number;
  category: string;
  invoice_number?: string;
  payment_date?: string;
  vat_amount?: number;
  status?: string;
  notes?: string;
  attachment_url?: string;
  created_by?: string;
}

export function usePurchases(filters?: {
  location?: string;
  supplier_id?: string;
  category?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: "invoice_date" | "created_at";
}) {
  return useQuery({
    queryKey: ["purchases", filters],
    queryFn: async () => {
      const orderField = filters?.sortBy || "invoice_date";
      let query = supabase
        .from("purchases")
        .select("*, suppliers(name)")
        .order(orderField, { ascending: false })
        .limit(200);

      if (filters?.location) query = query.eq("location", filters.location);
      if (filters?.supplier_id) query = query.eq("supplier_id", filters.supplier_id);
      if (filters?.category) query = query.eq("category", filters.category);
      if (filters?.dateFrom) query = query.gte("invoice_date", filters.dateFrom);
      if (filters?.dateTo) query = query.lte("invoice_date", filters.dateTo);

      const { data, error } = await query;
      if (error) throw error;
      return data as Purchase[];
    },
  });
}

export function useCreatePurchase() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (purchase: PurchaseInsert) => {
      const { data, error } = await supabase
        .from("purchases")
        .insert({ ...purchase, created_by: user?.id })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchases"] });
    },
  });
}

export function useUpdatePurchase() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<PurchaseInsert> & { id: string }) => {
      const { data, error } = await supabase
        .from("purchases")
        .update(updates)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchases"] });
    },
  });
}

export function useDeletePurchase() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("purchases").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchases"] });
    },
  });
}

export function useSuppliers() {
  return useQuery({
    queryKey: ["suppliers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("suppliers")
        .select("*")
        .order("name");
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateSupplier() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (supplier: { name: string; cvr?: string; email?: string; phone?: string; payment_terms?: string; default_category?: string }) => {
      const { data, error } = await supabase
        .from("suppliers")
        .insert(supplier)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
  });
}

export function useUpdateSupplier() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: { id: string; name?: string; cvr?: string; email?: string; phone?: string; payment_terms?: string; default_category?: string }) => {
      const { data, error } = await supabase
        .from("suppliers")
        .update(updates)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
  });
}
