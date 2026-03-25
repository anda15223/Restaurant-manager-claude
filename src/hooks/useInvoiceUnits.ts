import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface InvoiceUnit {
  id: string;
  raw_unit: string;
  normalized_unit: string;
  unit_category: string;
  language: string;
  supplier_id: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductPackConversion {
  id: string;
  product_id: string;
  normalized_unit: string;
  quantity_per_pack: number;
  base_unit: string;
  supplier_id: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  products?: { name: string } | null;
  suppliers?: { name: string } | null;
}

// ─── Invoice Units (unit dictionary) ───

export function useInvoiceUnits() {
  return useQuery({
    queryKey: ["invoice_units"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoice_units")
        .select("*")
        .order("raw_unit");
      if (error) throw error;
      return data as InvoiceUnit[];
    },
  });
}

export function useCreateInvoiceUnit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (unit: {
      raw_unit: string;
      normalized_unit: string;
      unit_category: string;
      language?: string;
      supplier_id?: string | null;
      notes?: string | null;
    }) => {
      const { data, error } = await supabase
        .from("invoice_units")
        .insert(unit)
        .select()
        .single();
      if (error) throw error;
      return data as InvoiceUnit;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["invoice_units"] }),
  });
}

export function useUpdateInvoiceUnit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<InvoiceUnit> & { id: string }) => {
      const { data, error } = await supabase
        .from("invoice_units")
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data as InvoiceUnit;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["invoice_units"] }),
  });
}

export function useDeleteInvoiceUnit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("invoice_units").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["invoice_units"] }),
  });
}

// ─── Product Pack Conversions ───

export function useProductPackConversions(productId?: string) {
  return useQuery({
    queryKey: ["product_pack_conversions", productId],
    queryFn: async () => {
      let query = supabase
        .from("product_pack_conversions")
        .select("*, products(name), suppliers(name)")
        .eq("is_active", true)
        .order("normalized_unit");
      if (productId) query = query.eq("product_id", productId);
      const { data, error } = await query;
      if (error) throw error;
      return data as ProductPackConversion[];
    },
  });
}

export function useCreatePackConversion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (conv: {
      product_id: string;
      normalized_unit: string;
      quantity_per_pack: number;
      base_unit: string;
      supplier_id?: string | null;
      notes?: string | null;
    }) => {
      const { data, error } = await supabase
        .from("product_pack_conversions")
        .insert(conv)
        .select()
        .single();
      if (error) throw error;
      return data as ProductPackConversion;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["product_pack_conversions"] }),
  });
}

export function useDeletePackConversion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("product_pack_conversions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["product_pack_conversions"] }),
  });
}

// ─── Normalization helpers ───

/** Normalize a raw invoice unit string to its internal meaning */
export function normalizeUnit(
  rawUnit: string,
  unitDictionary: InvoiceUnit[],
  supplierId?: string | null
): { normalized_unit: string; unit_category: string } | null {
  const upper = rawUnit.trim().toUpperCase();

  // Try supplier-specific first
  if (supplierId) {
    const supplierMatch = unitDictionary.find(
      (u) => u.raw_unit.toUpperCase() === upper && u.supplier_id === supplierId && u.is_active
    );
    if (supplierMatch) return { normalized_unit: supplierMatch.normalized_unit, unit_category: supplierMatch.unit_category };
  }

  // Then global (supplier_id is null)
  const globalMatch = unitDictionary.find(
    (u) => u.raw_unit.toUpperCase() === upper && !u.supplier_id && u.is_active
  );
  if (globalMatch) return { normalized_unit: globalMatch.normalized_unit, unit_category: globalMatch.unit_category };

  return null;
}

/** Check if a product+unit has a pack conversion */
export function findPackConversion(
  productId: string,
  normalizedUnit: string,
  conversions: ProductPackConversion[],
  supplierId?: string | null
): ProductPackConversion | null {
  // Supplier-specific first
  if (supplierId) {
    const match = conversions.find(
      (c) => c.product_id === productId && c.normalized_unit === normalizedUnit && c.supplier_id === supplierId && c.is_active
    );
    if (match) return match;
  }

  // Global
  return conversions.find(
    (c) => c.product_id === productId && c.normalized_unit === normalizedUnit && !c.supplier_id && c.is_active
  ) || null;
}
