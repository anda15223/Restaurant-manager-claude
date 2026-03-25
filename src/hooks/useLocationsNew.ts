import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useMyLocations } from "@/hooks/useUserLocations";
import { useIsAdmin } from "@/hooks/useUserLocations";

export interface Location {
  id: string;
  name: string;
  type: string;
  created_at: string;
}

/** Returns only the locations the current user has access to */
export function useLocationsNew() {
  const { data: myLocationNames = [] } = useMyLocations();
  const { data: isAdmin } = useIsAdmin();

  return useQuery({
    queryKey: ["locations_new", myLocationNames, isAdmin],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("locations")
        .select("*")
        .order("name");
      if (error) throw error;
      const all = data as Location[];

      // Admins see all locations
      if (isAdmin) return all;

      // Others only see their assigned locations
      return all.filter((l) => myLocationNames.includes(l.name));
    },
    enabled: myLocationNames.length > 0 || isAdmin === true,
  });
}

export function useStorageLocation() {
  const { data: locations } = useLocationsNew();
  return locations?.find((l) => l.type === "warehouse") || null;
}
