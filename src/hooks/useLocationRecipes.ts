import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface LocationRecipe {
  id: string;
  location_id: string;
  recipe_id: string;
  created_at: string;
}

export function useLocationRecipes(locationId?: string) {
  return useQuery({
    queryKey: ["location_recipes", locationId],
    enabled: !!locationId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("location_recipes" as any)
        .select("*")
        .eq("location_id", locationId!);
      if (error) throw error;
      return (data as any[]) as LocationRecipe[];
    },
  });
}

export function useAllLocationRecipes() {
  return useQuery({
    queryKey: ["location_recipes_all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("location_recipes" as any)
        .select("*");
      if (error) throw error;
      return (data as any[]) as LocationRecipe[];
    },
  });
}

export function useToggleLocationRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ locationId, recipeId, enabled }: { locationId: string; recipeId: string; enabled: boolean }) => {
      if (enabled) {
        const { error } = await supabase
          .from("location_recipes" as any)
          .insert({ location_id: locationId, recipe_id: recipeId } as any);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("location_recipes" as any)
          .delete()
          .eq("location_id", locationId)
          .eq("recipe_id", recipeId);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["location_recipes"] });
      qc.invalidateQueries({ queryKey: ["location_recipes_all"] });
    },
  });
}
