import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export interface StorageGroup {
  id: string;
  name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StorageGroupMember {
  id: string;
  storage_group_id: string;
  location_id: string;
  created_at: string;
  locations?: { id: string; name: string } | null;
}

export interface StorageZone {
  id: string;
  storage_group_id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface SharedCountSession {
  id: string;
  storage_group_id: string;
  date: string;
  status: string;
  counted_by: string | null;
  allocated_by: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface SharedCountEntry {
  id: string;
  session_id: string;
  storage_zone_id: string;
  product_id: string;
  quantity: number;
  created_at: string;
  products?: { name: string; display_name: string | null } | null;
  storage_zones?: { name: string } | null;
}

export function useStorageGroups() {
  return useQuery({
    queryKey: ["storage_groups"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("storage_groups")
        .select("*")
        .order("name");
      if (error) throw error;
      return data as StorageGroup[];
    },
  });
}

export function useStorageGroupMembers(groupId?: string) {
  return useQuery({
    queryKey: ["storage_group_members", groupId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("storage_group_members")
        .select("*, locations(id, name)")
        .eq("storage_group_id", groupId!);
      if (error) throw error;
      return data as StorageGroupMember[];
    },
    enabled: !!groupId,
  });
}

export function useStorageZones(groupId?: string) {
  return useQuery({
    queryKey: ["storage_zones", groupId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("storage_zones")
        .select("*")
        .eq("storage_group_id", groupId!)
        .eq("is_active", true)
        .order("sort_order");
      if (error) throw error;
      return data as StorageZone[];
    },
    enabled: !!groupId,
  });
}

/** Find which storage group a location belongs to (if any) */
export function useLocationStorageGroup(locationId?: string) {
  return useQuery({
    queryKey: ["location_storage_group", locationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("storage_group_members")
        .select("storage_group_id, storage_groups(id, name)")
        .eq("location_id", locationId!)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      // Also fetch all member location IDs
      const { data: members, error: mErr } = await supabase
        .from("storage_group_members")
        .select("location_id, locations(id, name)")
        .eq("storage_group_id", data.storage_group_id);
      if (mErr) throw mErr;
      return {
        groupId: data.storage_group_id,
        groupName: (data.storage_groups as any)?.name as string,
        memberLocationIds: (members || []).map((m: any) => m.location_id) as string[],
        members: (members || []).map((m: any) => ({
          locationId: m.location_id,
          locationName: m.locations?.name,
        })),
      };
    },
    enabled: !!locationId,
  });
}

/** Products from ALL locations in a storage group (union) */
export function useSharedStorageProducts(memberLocationIds?: string[]) {
  return useQuery({
    queryKey: ["shared_storage_products", memberLocationIds],
    queryFn: async () => {
      if (!memberLocationIds?.length) return [];
      const { data, error } = await supabase
        .from("location_products")
        .select("product_id, products:product_id(id, name, display_name, image_url, base_unit, category, is_active)")
        .in("location_id", memberLocationIds);
      if (error) throw error;
      // Deduplicate by product_id
      const seen = new Set<string>();
      return (data || [])
        .map((lp: any) => lp.products)
        .filter((p: any) => {
          if (!p || !p.is_active || seen.has(p.id)) return false;
          seen.add(p.id);
          return true;
        })
        .sort((a: any, b: any) => (a.name || "").localeCompare(b.name || ""));
    },
    enabled: !!memberLocationIds?.length,
  });
}

/** Get or create today's shared count session */
export function useGetOrCreateSharedSession() {
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (params: { storage_group_id: string; date: string }) => {
      // Check for existing session
      const { data: existing, error: fetchErr } = await supabase
        .from("shared_count_sessions")
        .select("*")
        .eq("storage_group_id", params.storage_group_id)
        .eq("date", params.date)
        .in("status", ["counting", "allocating"])
        .maybeSingle();
      if (fetchErr) throw fetchErr;
      if (existing) return existing as SharedCountSession;

      // Create new
      const { data, error } = await supabase
        .from("shared_count_sessions")
        .insert({
          storage_group_id: params.storage_group_id,
          date: params.date,
          counted_by: user?.id,
        })
        .select()
        .single();
      if (error) throw error;
      return data as SharedCountSession;
    },
  });
}

/** Upsert a shared count entry */
export function useUpsertSharedCountEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      session_id: string;
      storage_zone_id: string;
      product_id: string;
      quantity: number;
    }) => {
      // Try upsert via unique constraint
      const { error } = await supabase
        .from("shared_count_entries")
        .upsert(
          {
            session_id: params.session_id,
            storage_zone_id: params.storage_zone_id,
            product_id: params.product_id,
            quantity: params.quantity,
          },
          { onConflict: "session_id,storage_zone_id,product_id" }
        );
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["shared_count_entries"] }),
  });
}

/** Read shared count entries for a session */
export function useSharedCountEntries(sessionId?: string) {
  return useQuery({
    queryKey: ["shared_count_entries", sessionId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shared_count_entries")
        .select("*, products(name, display_name), storage_zones(name)")
        .eq("session_id", sessionId!);
      if (error) throw error;
      return data as SharedCountEntry[];
    },
    enabled: !!sessionId,
  });
}

export function useCreateStorageGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const { data, error } = await supabase
        .from("storage_groups")
        .insert({ name })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["storage_groups"] }),
  });
}

export function useDeleteStorageGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("storage_groups").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["storage_groups"] }),
  });
}

export function useAddGroupMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { storage_group_id: string; location_id: string }) => {
      const { error } = await supabase.from("storage_group_members").insert(params);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["storage_group_members"] }),
  });
}

export function useRemoveGroupMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("storage_group_members").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["storage_group_members"] }),
  });
}

export function useCreateStorageZone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { storage_group_id: string; name: string; sort_order?: number }) => {
      const { data, error } = await supabase
        .from("storage_zones")
        .insert(params)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["storage_zones"] }),
  });
}

export function useDeleteStorageZone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("storage_zones").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["storage_zones"] }),
  });
}
