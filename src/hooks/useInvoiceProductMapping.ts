import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface InvoiceProductMapping {
  id: string;
  invoice_product_name: string;
  product_id: string;
  created_by: string | null;
  created_at: string;
  products?: { name: string } | null;
}

export function useInvoiceProductMappings() {
  return useQuery({
    queryKey: ["invoice_product_mapping"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoice_product_mapping")
        .select("*, products(name)")
        .order("invoice_product_name");
      if (error) throw error;
      return data as InvoiceProductMapping[];
    },
  });
}

export function useCreateMapping() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (mapping: { invoice_product_name: string; product_id: string; created_by?: string }) => {
      const { data, error } = await supabase
        .from("invoice_product_mapping")
        .insert(mapping)
        .select("*, products(name)")
        .single();
      if (error) throw error;
      return data as InvoiceProductMapping;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["invoice_product_mapping"] }),
  });
}

export function useDeleteMapping() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("invoice_product_mapping").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["invoice_product_mapping"] }),
  });
}

/** Look up a product_id by invoice product name */
export async function resolveProductFromInvoiceName(name: string): Promise<string | null> {
  const normalized = name.trim().toLowerCase();
  const { data } = await supabase
    .from("invoice_product_mapping")
    .select("product_id")
    .ilike("invoice_product_name", normalized)
    .limit(1)
    .single();
  return data?.product_id || null;
}
