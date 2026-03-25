import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface LocationItem {
  id: string;
  name: string;
  shortName: string;
}

const DEFAULT_LOCATIONS: LocationItem[] = [
  { id: "Gaia Aarhus", name: "Gaia Aarhus", shortName: "Gaia" },
  { id: "The Fish Bistro", name: "The Fish Bistro", shortName: "Bistro" },
  { id: "The Fish Project Helsingor", name: "The Fish Project Helsingor", shortName: "Helsingor" },
  { id: "The Fish Project Zoo", name: "The Fish Project Zoo", shortName: "Zoo" },
  { id: "The Fish Project Reffen", name: "The Fish Project Reffen", shortName: "Reffen" },
  { id: "Storage Søborg", name: "Storage Søborg", shortName: "Storage Søborg" },
  { id: "Storage Aarhus", name: "Storage Aarhus", shortName: "Storage Aarhus" },
];

function generateShortName(name: string): string {
  // Try to get last word as short name
  const parts = name.trim().split(/\s+/);
  return parts[parts.length - 1];
}

/**
 * Returns all known locations: defaults merged with any additional locations
 * found in api_configurations or user_locations tables.
 */
export function useLocations() {
  return useQuery({
    queryKey: ["all-locations"],
    queryFn: async () => {
      // Fetch distinct locations from both tables in parallel
      const [apiConfigResult, userLocResult] = await Promise.all([
        supabase
          .from("api_configurations")
          .select("location")
          .neq("location", "_global"),
        supabase
          .from("user_locations")
          .select("location"),
      ]);

      const dbLocations = new Set<string>();

      apiConfigResult.data?.forEach((r) => dbLocations.add(r.location));
      userLocResult.data?.forEach((r) => dbLocations.add(r.location));

      const defaultIds = new Set(DEFAULT_LOCATIONS.map((l) => l.id));
      const extraLocations: LocationItem[] = [];

      dbLocations.forEach((loc) => {
        if (!defaultIds.has(loc)) {
          extraLocations.push({
            id: loc,
            name: loc,
            shortName: generateShortName(loc),
          });
        }
      });

      return [...DEFAULT_LOCATIONS, ...extraLocations.sort((a, b) => a.name.localeCompare(b.name))];
    },
    staleTime: 30_000,
  });
}

// Re-export for backwards compatibility
export { DEFAULT_LOCATIONS as LOCATIONS };
