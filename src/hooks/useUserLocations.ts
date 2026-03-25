import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

interface UserLocation {
  id: string;
  user_id: string;
  location: string;
  created_at: string;
}

type AppRole = "admin" | "manager" | "staff" | "super_admin";

interface UserWithLocations {
  user_id: string;
  email: string;
  display_name: string | null;
  locations: string[];
  role: AppRole | null;
}

// Fetch current user's allowed locations
export function useMyLocations() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["my-locations", user?.id],
    queryFn: async () => {
      if (!user) return [];

      const { data, error } = await supabase
        .from("user_locations")
        .select("location")
        .eq("user_id", user.id);

      if (error) throw error;
      return data.map((d) => d.location);
    },
    enabled: !!user,
  });
}

// Fetch all users with their locations (admin only)
export function useAllUsersWithLocations() {
  return useQuery({
    queryKey: ["all-users-locations"],
    queryFn: async () => {
      // Try to sync emails in background (non-blocking - don't fail if it errors)
      try {
        await supabase.functions.invoke("sync-user-emails");
      } catch (e) {
        console.warn("Email sync failed (non-critical):", e);
      }

      // Fetch profiles, locations, and roles in parallel
      const [profilesResult, locationsResult, rolesResult] = await Promise.all([
        supabase.from("profiles").select("user_id, display_name, email"),
        supabase.from("user_locations").select("*"),
        supabase.from("user_roles").select("user_id, role"),
      ]);

      if (profilesResult.error) throw profilesResult.error;
      if (locationsResult.error) throw locationsResult.error;
      if (rolesResult.error) throw rolesResult.error;

      const profiles = profilesResult.data;
      const locations = locationsResult.data;
      const roles = rolesResult.data;

      // Build roles map (user_id -> role)
      const rolesMap = new Map<string, AppRole>();
      roles?.forEach((r) => {
        rolesMap.set(r.user_id, r.role as AppRole);
      });

      // Build users map
      const usersMap = new Map<string, UserWithLocations>();

      profiles?.forEach((profile) => {
        usersMap.set(profile.user_id, {
          user_id: profile.user_id,
          email: profile.email || "",
          display_name: profile.display_name,
          locations: [],
          role: rolesMap.get(profile.user_id) || null,
        });
      });

      locations?.forEach((loc) => {
        const user = usersMap.get(loc.user_id);
        if (user) {
          user.locations.push(loc.location);
        }
      });

      return Array.from(usersMap.values());
    },
  });
}

// Add location to user
export function useAddUserLocation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ userId, location }: { userId: string; location: string }) => {
      const { error } = await supabase
        .from("user_locations")
        .insert({ user_id: userId, location });

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["all-users-locations"] });
      queryClient.invalidateQueries({ queryKey: ["my-locations"] });
    },
  });
}

// Remove location from user
export function useRemoveUserLocation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ userId, location }: { userId: string; location: string }) => {
      const { error } = await supabase
        .from("user_locations")
        .delete()
        .eq("user_id", userId)
        .eq("location", location);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["all-users-locations"] });
      queryClient.invalidateQueries({ queryKey: ["my-locations"] });
    },
  });
}

// Check if current user is admin or super_admin
export function useIsAdmin() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["is-admin", user?.id],
    queryFn: async () => {
      if (!user) return false;

      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .in("role", ["admin", "super_admin"])
        .maybeSingle();

      if (error) throw error;
      return !!data;
    },
    enabled: !!user,
  });
}

// Check if current user is super_admin
export function useIsSuperAdmin() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["is-super-admin", user?.id],
    queryFn: async () => {
      if (!user) return false;

      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "super_admin")
        .maybeSingle();

      if (error) throw error;
      return !!data;
    },
    enabled: !!user,
  });
}
