import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface SupplierProductMapping {
  id: string;
  supplier_id: string;
  supplier_product_code: string;
  supplier_product_name: string | null;
  inventory_product_id: string;
  confidence_score: number;
  match_count: number;
  created_at: string;
  updated_at: string;
  products?: { name: string; display_name: string | null } | null;
}

function stripLeadingSupplierPrefix(desc: string): string {
  const trimmed = desc.trim();

  // Common OCR prefix patterns from suppliers, e.g. "00001 11645: ..." or "11053-WILD: ..."
  const colonPrefixed = trimmed.match(/^([a-z0-9\s\-\/]{2,32})\s*:\s*(.+)$/i);
  if (colonPrefixed) {
    const prefix = colonPrefixed[1];
    const rest = colonPrefixed[2];
    if (/\d/.test(prefix) && rest?.trim()) return rest.trim();
  }

  // Numeric prefixes without colon, e.g. "00005 Vannamei rejer"
  return trimmed.replace(/^\s*(?:\d{3,}\s+){1,3}(?=[a-zæøåäö])/i, "").trim();
}

export function useSupplierProductMappings(supplierId?: string) {
  return useQuery({
    queryKey: ["supplier_product_map", supplierId],
    queryFn: async () => {
      let query = supabase
        .from("supplier_product_map")
        .select("*, products(name, display_name)")
        .order("supplier_product_code");
      if (supplierId) query = query.eq("supplier_id", supplierId);
      const { data, error } = await query;
      if (error) throw error;
      return data as SupplierProductMapping[];
    },
  });
}

export function useCreateSupplierProductMapping() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (mapping: {
      supplier_id: string;
      supplier_product_code: string;
      supplier_product_name?: string;
      inventory_product_id: string;
    }) => {
      const { data, error } = await supabase
        .from("supplier_product_map")
        .insert(mapping)
        .select("*, products(name, display_name)")
        .single();
      if (error) throw error;
      return data as SupplierProductMapping;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["supplier_product_map"] });
    },
  });
}

export function useDeleteSupplierProductMapping() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("supplier_product_map").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["supplier_product_map"] });
    },
  });
}

/**
 * Look up a supplier product code in the mapping table.
 * Returns the inventory product ID if found, null otherwise.
 */
export async function lookupSupplierCode(
  supplierId: string,
  supplierProductCode: string
): Promise<{ inventory_product_id: string; id: string } | null> {
  const { data } = await supabase
    .from("supplier_product_map")
    .select("id, inventory_product_id")
    .eq("supplier_id", supplierId)
    .eq("supplier_product_code", supplierProductCode.trim())
    .maybeSingle();
  return data;
}

/**
 * Increment match_count for a mapping (called on each successful auto-match).
 */
export async function incrementMatchCount(mappingId: string) {
  // Simple increment via update — read current, then update
  const { data } = await supabase
    .from("supplier_product_map")
    .select("match_count")
    .eq("id", mappingId)
    .maybeSingle();
  const current = (data as any)?.match_count || 0;
  await supabase
    .from("supplier_product_map")
    .update({ match_count: current + 1, updated_at: new Date().toISOString() } as any)
    .eq("id", mappingId);
}

/**
 * Normalize a product description into a stable key for description-based mapping.
 * Strips size/weight info, lowercases, removes extra whitespace.
 */
export function normalizeDescriptionKey(desc: string): string {
  const cleaned = stripLeadingSupplierPrefix(desc);
  return cleaned
    .toLowerCase()
    .replace(/[^a-zæøåäö0-9\s]/gi, " ")  // strip punctuation
    .replace(/\d[\d\/\+\-]*\s*(gr|g|kg|ml|l)\b/gi, "")  // strip weight/size patterns
    .replace(/\b(iqf|frozen|fresh|organic|øko|pacific|atlantic|superior|quality)\b/gi, "")  // strip common modifiers
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Generate a description-based supplier code key.
 * Prefixed with "desc:" to distinguish from real product codes.
 */
export function descriptionKey(desc: string): string {
  const normalized = normalizeDescriptionKey(desc);
  return `desc:${normalized}`;
}

/**
 * Batch lookup: given a supplier and list of product codes OR descriptions, return all existing mappings.
 * For lines without product codes, uses normalized description as fallback key.
 */
export async function batchLookupSupplierCodes(
  supplierId: string,
  codes: string[]
): Promise<Map<string, { inventory_product_id: string; mapping_id: string }>> {
  if (!codes.length || !supplierId) return new Map();
  const uniqueCodes = [...new Set(codes.map((c) => c.trim()).filter(Boolean))];
  const { data } = await supabase
    .from("supplier_product_map")
    .select("id, supplier_product_code, inventory_product_id")
    .eq("supplier_id", supplierId)
    .in("supplier_product_code", uniqueCodes);

  const map = new Map<string, { inventory_product_id: string; mapping_id: string }>();
  (data || []).forEach((row: any) => {
    map.set(row.supplier_product_code, {
      inventory_product_id: row.inventory_product_id,
      mapping_id: row.id,
    });
  });
  return map;
}
