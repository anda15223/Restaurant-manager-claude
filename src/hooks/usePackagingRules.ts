import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface SupplierPackagingRule {
  id: string;
  supplier_id: string;
  product_id: string;
  raw_description_pattern: string;
  purchase_unit: string;
  contains_qty: number;
  base_unit: string;
  multiplier: number | null;
  source: string;
  confidence: number;
  effective_from: string | null;
  effective_to: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  products?: { name: string; display_name: string | null } | null;
}

export function useSupplierPackagingRules(supplierId?: string | null) {
  return useQuery({
    queryKey: ["supplier_packaging_rules", supplierId],
    queryFn: async () => {
      let query = supabase
        .from("supplier_packaging_rules")
        .select("*, products(name, display_name)")
        .eq("is_active", true)
        .order("created_at", { ascending: false });
      if (supplierId) query = query.eq("supplier_id", supplierId);
      const { data, error } = await query;
      if (error) throw error;
      return data as SupplierPackagingRule[];
    },
    enabled: !!supplierId,
  });
}

export function useCreatePackagingRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rule: {
      supplier_id: string;
      product_id: string;
      raw_description_pattern: string;
      purchase_unit: string;
      contains_qty: number;
      base_unit: string;
      multiplier?: number | null;
      source?: string;
      confidence?: number;
    }) => {
      const { data, error } = await supabase
        .from("supplier_packaging_rules")
        .insert(rule)
        .select()
        .single();
      if (error) throw error;
      return data as SupplierPackagingRule;
    },
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: ["supplier_packaging_rules", variables.supplier_id] });
      qc.invalidateQueries({ queryKey: ["supplier_packaging_rules"] });
    },
  });
}

/**
 * Find an existing packaging rule for a supplier+product combination.
 * Checks date-effectiveness if applicable.
 */
export function findPackagingRule(
  rules: SupplierPackagingRule[],
  productId: string,
  invoiceDate?: string
): SupplierPackagingRule | null {
  const now = invoiceDate || new Date().toISOString().split("T")[0];
  return rules.find((r) => {
    if (r.product_id !== productId || !r.is_active) return false;
    if (r.effective_from && r.effective_from > now) return false;
    if (r.effective_to && r.effective_to < now) return false;
    return true;
  }) || null;
}

/**
 * Fuzzy-match a description pattern against existing rules.
 * Useful for auto-applying rules to new invoice lines.
 */
export function findPackagingRuleByDescription(
  rules: SupplierPackagingRule[],
  description: string,
  invoiceDate?: string
): SupplierPackagingRule | null {
  const now = invoiceDate || new Date().toISOString().split("T")[0];
  const normalizedDesc = description.toLowerCase().trim();

  return rules.find((r) => {
    if (!r.is_active) return false;
    if (r.effective_from && r.effective_from > now) return false;
    if (r.effective_to && r.effective_to < now) return false;
    // Check if the rule pattern matches
    const pattern = r.raw_description_pattern.toLowerCase().trim();
    return normalizedDesc.includes(pattern) || pattern.includes(normalizedDesc);
  }) || null;
}
