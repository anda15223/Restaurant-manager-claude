import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface Unit {
  id: string;
  code: string;
  description: string | null;
  created_at: string;
}

export interface Product {
  id: string;
  name: string;
  display_name: string | null;
  category: string | null;
  image_url: string | null;
  base_unit: string | null;
  storage_type: string | null;
  is_active: boolean;
  default_unit_id: string | null;
  producer: string | null;
  created_at: string;
  updated_at: string;
}

export interface InventoryBalance {
  id: string;
  location_id: string;
  product_id: string;
  qty_on_hand: number;
  avg_unit_cost: number | null;
  updated_at: string;
}

export function useUnits() {
  return useQuery({
    queryKey: ["units"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("units")
        .select("*")
        .order("code");
      if (error) throw error;
      return data as Unit[];
    },
  });
}

export function useCreateUnit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (unit: { code: string; description?: string }) => {
      const { data, error } = await supabase
        .from("units")
        .insert(unit)
        .select()
        .single();
      if (error) throw error;
      return data as Unit;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["units"] });
    },
  });
}

export function useProducts() {
  return useQuery({
    queryKey: ["products"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .order("name");
      if (error) throw error;
      return data as Product[];
    },
  });
}

export function useCreateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (product: { name: string; default_unit_id?: string }) => {
      const { data, error } = await supabase
        .from("products")
        .insert(product)
        .select()
        .single();
      if (error) throw error;
      return data as Product;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
    },
  });
}

export function useInventoryBalances(locationId?: string) {
  return useQuery({
    queryKey: ["inventory_balances", locationId],
    queryFn: async () => {
      let query = supabase
        .from("inventory_balances")
        .select("*, products(name), units:products(default_unit_id)")
        .order("updated_at", { ascending: false });
      if (locationId) query = query.eq("location_id", locationId);
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateInventoryMovements() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      movements: Array<{
        location_id: string;
        product_id: string;
        qty: number;
        unit_id: string;
        unit_cost?: number;
        movement_type: "purchase" | "import" | "transfer_in" | "transfer_out" | "adjustment";
        reference_type?: string;
        reference_id?: string;
        created_by?: string;
      }>
    ) => {
      const { data, error } = await supabase
        .from("inventory_movements")
        .insert(movements)
        .select();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inventory_balances"] });
      queryClient.invalidateQueries({ queryKey: ["inventory_movements"] });
    },
  });
}

/**
 * Strip leading supplier prefixes from product descriptions.
 * E.g. "00001 11645: Vannamei rejer, rå, pillede, renset," → "Vannamei rejer, rå, pillede, renset,"
 * E.g. "00005 Vannamei rejer" → "Vannamei rejer"
 */
function stripSupplierPrefix(desc: string): string {
  const trimmed = desc.trim();
  // Pattern: "00001 11645: description" (colon-separated prefix with digits)
  const colonMatch = trimmed.match(/^([a-z0-9\s\-\/]{2,32})\s*:\s*(.+)$/i);
  if (colonMatch) {
    const prefix = colonMatch[1];
    const rest = colonMatch[2];
    if (/\d/.test(prefix) && rest?.trim()) return rest.trim();
  }
  // Pattern: "00005 Vannamei rejer" (numeric prefix without colon)
  const numericPrefix = trimmed.replace(/^\s*(?:\d{3,}\s+){1,3}(?=[a-zæøåäö])/i, "").trim();
  if (numericPrefix !== trimmed && numericPrefix.length > 3) return numericPrefix;
  return trimmed;
}

// Helper: find or create a product by name
// Uses a multi-tier match: (1) exact name, (1b) stripped-prefix name match, (2) product_aliases, (3) create new
export async function findOrCreateProduct(
  name: string,
  defaultUnitId?: string,
  opts?: { supplierCode?: string; baseUnit?: string; supplierId?: string; producer?: string }
): Promise<Product> {
  const normalized = name.trim();
  const stripped = stripSupplierPrefix(normalized);

  // Tier 1a: exact product name match
  const { data: existing } = await supabase
    .from("products")
    .select("*")
    .ilike("name", normalized)
    .limit(1)
    .single();

  if (existing) {
    const updates: Record<string, string> = {};
    if (opts?.supplierCode && !existing.supplier_code) updates.supplier_code = opts.supplierCode;
    if (opts?.baseUnit && !existing.base_unit) updates.base_unit = opts.baseUnit;
    if (opts?.producer && !existing.producer) updates.producer = opts.producer;
    if (Object.keys(updates).length > 0) {
      await supabase.from("products").update(updates).eq("id", existing.id);
      return { ...existing, ...updates } as Product;
    }
    return existing as Product;
  }

  // Tier 1b: match existing products by stripped prefix
  // Search for products whose name ENDS WITH the stripped description (after removing their own prefix)
  if (stripped !== normalized && stripped.length > 5) {
    const { data: candidates } = await supabase
      .from("products")
      .select("*")
      .eq("is_active", true);

    if (candidates && candidates.length > 0) {
      // Find a product whose stripped name matches our stripped name
      const strippedLower = stripped.toLowerCase();
      const match = candidates.find((p) => {
        const pStripped = stripSupplierPrefix(p.name).toLowerCase();
        return pStripped === strippedLower;
      });
      if (match) {
        const updates: Record<string, string> = {};
        if (opts?.supplierCode && !match.supplier_code) updates.supplier_code = opts.supplierCode;
        if (opts?.baseUnit && !match.base_unit) updates.base_unit = opts.baseUnit;
        if (opts?.producer && !match.producer) updates.producer = opts.producer;
        if (Object.keys(updates).length > 0) {
          await supabase.from("products").update(updates).eq("id", match.id);
          return { ...match, ...updates } as Product;
        }
        return match as Product;
      }
    }
  }

  // Tier 2: check product_aliases — fetch all verified aliases sorted by length (longest first)
  const { data: aliases } = await supabase
    .from("product_aliases")
    .select("alias_name, product_id, supplier_id")
    .eq("is_verified", true)
    .order("alias_name");

  if (aliases && aliases.length > 0) {
    const inputUpper = stripped.toUpperCase(); // Use stripped name for alias matching too
    // Sort by descending alias length to prefer the most specific match
    const sorted = [...aliases].sort((a, b) => b.alias_name.length - a.alias_name.length);

    // Try supplier-specific aliases first, then global
    let matchedProductId: string | null = null;

    for (const alias of sorted) {
      const aliasUpper = alias.alias_name.toUpperCase();
      const aliasStripped = stripSupplierPrefix(alias.alias_name).toUpperCase();
      // Check if the input contains the alias OR the alias contains the input (using stripped versions)
      if (inputUpper.includes(aliasStripped) || aliasStripped.includes(inputUpper)) {
        // Prefer supplier-specific match
        if (opts?.supplierId && alias.supplier_id === opts.supplierId) {
          matchedProductId = alias.product_id;
          break;
        }
        // Accept global alias as fallback
        if (!matchedProductId && !alias.supplier_id) {
          matchedProductId = alias.product_id;
        }
        // Accept any supplier alias as second fallback
        if (!matchedProductId) {
          matchedProductId = alias.product_id;
        }
      }
    }

    if (matchedProductId) {
      const { data: matched } = await supabase
        .from("products")
        .select("*")
        .eq("id", matchedProductId)
        .single();
      if (matched) {
        const updates: Record<string, string> = {};
        if (opts?.supplierCode && !matched.supplier_code) updates.supplier_code = opts.supplierCode;
        if (opts?.baseUnit && !matched.base_unit) updates.base_unit = opts.baseUnit;
        if (opts?.producer && !matched.producer) updates.producer = opts.producer;
        if (Object.keys(updates).length > 0) {
          await supabase.from("products").update(updates).eq("id", matched.id);
          return { ...matched, ...updates } as Product;
        }
        return matched as Product;
      }
    }
  }

  // Tier 3: create new product
  const { data: created, error } = await supabase
    .from("products")
    .insert({
      name: normalized,
      default_unit_id: defaultUnitId || null,
      supplier_code: opts?.supplierCode || null,
      base_unit: opts?.baseUnit || null,
      producer: opts?.producer || null,
    })
    .select()
    .single();
  if (error) throw error;
  return created as Product;
}

// Helper: find a unit by code (case-insensitive)
export async function findUnitByCode(code: string): Promise<Unit | null> {
  const { data } = await supabase
    .from("units")
    .select("*")
    .ilike("code", code.trim())
    .limit(1)
    .single();
  return data as Unit | null;
}
