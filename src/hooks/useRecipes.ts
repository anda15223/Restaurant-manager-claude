import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface Recipe {
  id: string;
  name: string;
  type: string;
  yield_qty: number;
  yield_unit: string;
  yield_portions: number | null;
  is_active: boolean;
  valid_from: string | null;
  valid_to: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecipeIngredient {
  id: string;
  recipe_id: string;
  product_id: string | null;
  sub_recipe_id: string | null;
  quantity: number;
  unit: string;
  prep_loss_pct: number | null;
  notes: string | null;
  created_at: string;
  products?: { name: string; display_name: string | null; image_url: string | null } | null;
  recipes?: { name: string; type: string; yield_portions: number | null } | null;
}

export interface MenuItem {
  id: string;
  pos_code: string | null;
  name: string;
  category: string | null;
  sales_price: number | null;
  is_active: boolean;
  recipe_id: string | null;
  created_at: string;
  updated_at: string;
  recipes?: { name: string } | null;
}

// ─── Recipes ───

export function useRecipes() {
  return useQuery({
    queryKey: ["recipes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("recipes")
        .select("*")
        .order("name");
      if (error) throw error;
      return data as Recipe[];
    },
  });
}

export function useRecipe(id?: string) {
  return useQuery({
    queryKey: ["recipes", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("recipes")
        .select("*")
        .eq("id", id!)
        .single();
      if (error) throw error;
      return data as Recipe;
    },
  });
}

export function useCreateRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (recipe: { name: string; type?: string; yield_qty?: number; yield_unit?: string; yield_portions?: number; notes?: string }) => {
      const { data, error } = await supabase.from("recipes").insert(recipe).select().single();
      if (error) throw error;
      return data as Recipe;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["recipes"] }),
  });
}

export function useUpdateRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Recipe> & { id: string }) => {
      const { data, error } = await supabase.from("recipes").update(updates).eq("id", id).select().single();
      if (error) throw error;
      return data as Recipe;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["recipes"] }),
  });
}

export function useDeleteRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("recipes").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["recipes"] }),
  });
}

// ─── Recipe Ingredients ───

export function useRecipeIngredients(recipeId?: string) {
  return useQuery({
    queryKey: ["recipe_ingredients", recipeId],
    enabled: !!recipeId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("recipe_ingredients")
        .select("*, products(name, display_name, image_url), recipes!recipe_ingredients_sub_recipe_id_fkey(name, type, yield_portions)")
        .eq("recipe_id", recipeId!)
        .order("created_at");
      if (error) throw error;
      return data as RecipeIngredient[];
    },
  });
}

export function useAddRecipeIngredient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ingredient: {
      recipe_id: string;
      product_id?: string | null;
      sub_recipe_id?: string | null;
      quantity: number;
      unit: string;
      prep_loss_pct?: number;
      notes?: string;
    }) => {
      const payload: any = {
        recipe_id: ingredient.recipe_id,
        quantity: ingredient.quantity,
        unit: ingredient.unit,
        prep_loss_pct: ingredient.prep_loss_pct,
        notes: ingredient.notes,
      };
      if (ingredient.sub_recipe_id) {
        payload.sub_recipe_id = ingredient.sub_recipe_id;
        payload.product_id = null;
      } else {
        payload.product_id = ingredient.product_id;
        payload.sub_recipe_id = null;
      }
      const { data, error } = await supabase.from("recipe_ingredients").insert(payload).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_, vars) => qc.invalidateQueries({ queryKey: ["recipe_ingredients", vars.recipe_id] }),
  });
}

export function useUpdateRecipeIngredient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, recipe_id, ...updates }: { id: string; recipe_id: string; quantity?: number; unit?: string; prep_loss_pct?: number; notes?: string }) => {
      const { error } = await supabase.from("recipe_ingredients").update(updates).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, vars) => qc.invalidateQueries({ queryKey: ["recipe_ingredients", vars.recipe_id] }),
  });
}

export function useDeleteRecipeIngredient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, recipe_id }: { id: string; recipe_id: string }) => {
      const { error } = await supabase.from("recipe_ingredients").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, vars) => qc.invalidateQueries({ queryKey: ["recipe_ingredients", vars.recipe_id] }),
  });
}

// ─── Menu Items ───

export function useMenuItems() {
  return useQuery({
    queryKey: ["menu_items"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("menu_items")
        .select("*, recipes(name)")
        .order("name");
      if (error) throw error;
      return data as MenuItem[];
    },
  });
}

export function useCreateMenuItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (item: { name: string; pos_code?: string; category?: string; sales_price?: number; recipe_id?: string }) => {
      const { data, error } = await supabase.from("menu_items").insert(item).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["menu_items"] }),
  });
}

export function useUpdateMenuItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: { id: string; name?: string; pos_code?: string; category?: string; sales_price?: number; recipe_id?: string | null; is_active?: boolean }) => {
      const { error } = await supabase.from("menu_items").update(updates).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["menu_items"] }),
  });
}

export function useDeleteMenuItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("menu_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["menu_items"] }),
  });
}
