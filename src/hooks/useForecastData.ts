import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { format, subDays, getDay } from "date-fns";

export interface ForecastItem {
  pos_item_name: string;
  avgQty: number;
  avgRevenue: number;
  revenuePct: number;
  forecastQty: number;
  forecastRevenue: number;
  dataPoints: number;
}

export interface ForecastIngredient {
  product_id: string;
  product_name: string;
  total_qty: number;
  unit: string;
}

export interface ForecastBatch {
  recipe_id: string;
  recipe_name: string;
  batches_needed: number;
  yield_portions: number;
  notes: string | null;
  ingredients: { product_name: string; qty_per_batch: number; total_qty: number; unit: string }[];
}

type Method = "weekday" | "trailing30";

export function useForecastData(location: string, targetDate: Date, method: Method, expectedSales?: number) {
  return useQuery({
    queryKey: ["forecast", location, format(targetDate, "yyyy-MM-dd"), method, expectedSales],
    queryFn: async () => {
      const dateStr = format(targetDate, "yyyy-MM-dd");
      const targetDow = getDay(targetDate);

      const from30 = format(subDays(targetDate, 30), "yyyy-MM-dd");
      const { data: lines, error } = await supabase
        .from("sales_item_lines")
        .select("pos_item_name, quantity, total_price, date")
        .eq("location", location)
        .gte("date", from30)
        .lt("date", dateStr)
        .order("date", { ascending: false });

      if (error) throw error;
      if (!lines || lines.length === 0) return { items: [], totalAvgRevenue: 0 };

      const productMap = new Map<string, { totalQty: number; totalRev: number; count: number; weekdayQty: number; weekdayRev: number; weekdayCount: number }>();
      const allDates = new Set<string>();
      const weekdayDates = new Set<string>();

      for (const line of lines) {
        const name = line.pos_item_name || "Unknown";
        const d = line.date;
        allDates.add(d);
        const dow = getDay(new Date(d + "T12:00:00"));
        const isTargetDay = dow === targetDow;
        if (isTargetDay) weekdayDates.add(d);

        if (!productMap.has(name)) {
          productMap.set(name, { totalQty: 0, totalRev: 0, count: 0, weekdayQty: 0, weekdayRev: 0, weekdayCount: 0 });
        }
        const p = productMap.get(name)!;
        p.totalQty += Number(line.quantity);
        p.totalRev += Number(line.total_price || 0);
        p.count++;
        if (isTargetDay) {
          p.weekdayQty += Number(line.quantity);
          p.weekdayRev += Number(line.total_price || 0);
          p.weekdayCount++;
        }
      }

      const numAllDays = allDates.size || 1;
      const numWeekdayDays = weekdayDates.size || 1;

      let totalAvgRevenue = 0;
      const intermediate: { name: string; avgQty: number; avgRev: number; dataPoints: number }[] = [];

      for (const [name, p] of productMap) {
        const avgQty = method === "weekday" ? p.weekdayQty / numWeekdayDays : p.totalQty / numAllDays;
        const avgRev = method === "weekday" ? p.weekdayRev / numWeekdayDays : p.totalRev / numAllDays;
        const dp = method === "weekday" ? numWeekdayDays : numAllDays;
        totalAvgRevenue += avgRev;
        intermediate.push({ name, avgQty, avgRev, dataPoints: dp });
      }

      const scaleFactor = expectedSales && totalAvgRevenue > 0 ? expectedSales / totalAvgRevenue : 1;

      const items: ForecastItem[] = intermediate
        .map((i) => ({
          pos_item_name: i.name,
          avgQty: Math.round(i.avgQty * 10) / 10,
          avgRevenue: Math.round(i.avgRev),
          revenuePct: totalAvgRevenue > 0 ? Math.round((i.avgRev / totalAvgRevenue) * 1000) / 10 : 0,
          forecastQty: Math.round(i.avgQty * scaleFactor * 10) / 10,
          forecastRevenue: Math.round(i.avgRev * scaleFactor),
          dataPoints: i.dataPoints,
        }))
        .filter((i) => i.avgQty > 0)
        .sort((a, b) => b.revenuePct - a.revenuePct);

      return { items, totalAvgRevenue: Math.round(totalAvgRevenue) };
    },
  });
}

export function useForecastIngredients(location: string, forecastItems: ForecastItem[]) {
  return useQuery({
    queryKey: ["forecast-ingredients", location, forecastItems.map((i) => `${i.pos_item_name}:${i.forecastQty}`)],
    queryFn: async () => {
      if (forecastItems.length === 0) return { ingredients: [], batches: [] };

      // Get menu items matching POS names
      const posNames = forecastItems.map((i) => i.pos_item_name);
      const { data: menuItems } = await supabase
        .from("menu_items")
        .select("id, name, recipe_id, pos_code")
        .not("recipe_id", "is", null);

      if (!menuItems || menuItems.length === 0) return { ingredients: [], batches: [] };

      // Match POS names to menu items
      const posToMenu = new Map<string, { recipe_id: string; menu_item_id: string }>();
      for (const mi of menuItems) {
        for (const posName of posNames) {
          if (
            mi.name.toLowerCase() === posName.toLowerCase() ||
            (mi.pos_code && mi.pos_code.toLowerCase() === posName.toLowerCase())
          ) {
            posToMenu.set(posName, { recipe_id: mi.recipe_id!, menu_item_id: mi.id });
          }
        }
      }

      if (posToMenu.size === 0) return { ingredients: [], batches: [] };

      // Get recipe ingredients (including sub-recipes)
      const recipeIds = [...new Set([...posToMenu.values()].map((v) => v.recipe_id))];
      const { data: allIngredients } = await supabase
        .from("recipe_ingredients")
        .select("recipe_id, product_id, sub_recipe_id, quantity, unit, prep_loss_pct, products(name, display_name)")
        .in("recipe_id", recipeIds);

      if (!allIngredients || allIngredients.length === 0) return { ingredients: [], batches: [] };

      // Get sub-recipe details (batch recipes)
      const subRecipeIds = allIngredients
        .filter((i: any) => i.sub_recipe_id)
        .map((i: any) => i.sub_recipe_id);

      let subRecipeMap = new Map<string, { name: string; yield_portions: number; notes: string | null }>();
      let subRecipeIngredients: any[] = [];

      if (subRecipeIds.length > 0) {
        const { data: subRecipes } = await supabase
          .from("recipes")
          .select("id, name, yield_portions, notes")
          .in("id", subRecipeIds);

        if (subRecipes) {
          for (const sr of subRecipes) {
            subRecipeMap.set(sr.id, { name: sr.name, yield_portions: sr.yield_portions || 1, notes: sr.notes });
          }
        }

        const { data: subIngs } = await supabase
          .from("recipe_ingredients")
          .select("recipe_id, product_id, quantity, unit, prep_loss_pct, products(name, display_name)")
          .in("recipe_id", subRecipeIds);

        if (subIngs) subRecipeIngredients = subIngs;
      }

      // Aggregate direct ingredients and batch requirements
      const ingredientMap = new Map<string, { product_name: string; total_qty: number; unit: string }>();
      const batchMap = new Map<string, { portions_needed: number }>();

      for (const fi of forecastItems) {
        const match = posToMenu.get(fi.pos_item_name);
        if (!match) continue;

        const recipeIngs = allIngredients.filter((ing: any) => ing.recipe_id === match.recipe_id);
        for (const ing of recipeIngs) {
          if ((ing as any).sub_recipe_id) {
            // Track batch portions needed
            const srId = (ing as any).sub_recipe_id;
            const portionsPerItem = Number(ing.quantity); // e.g. 0.0125 batch = 1/80
            const sr = subRecipeMap.get(srId);
            const yieldPortions = sr?.yield_portions || 1;
            // Convert batch fraction to portions
            const portionsNeeded = portionsPerItem * yieldPortions * fi.forecastQty;
            if (batchMap.has(srId)) {
              batchMap.get(srId)!.portions_needed += portionsNeeded;
            } else {
              batchMap.set(srId, { portions_needed: portionsNeeded });
            }
          } else {
            // Direct product ingredient
            const prepLoss = 1 + (Number(ing.prep_loss_pct || 0) / 100);
            const qtyPerPortion = Number(ing.quantity) * prepLoss;
            const totalQty = qtyPerPortion * fi.forecastQty;

            const key = `${ing.product_id}|${ing.unit}`;
            if (ingredientMap.has(key)) {
              ingredientMap.get(key)!.total_qty += totalQty;
            } else {
              const prod = ing.products as any;
              ingredientMap.set(key, {
                product_name: prod?.display_name || prod?.name || "Unknown",
                total_qty: totalQty,
                unit: ing.unit,
              });
            }
          }
        }
      }

      // Expand batch recipes into raw ingredients
      const batches: ForecastBatch[] = [];
      for (const [srId, batch] of batchMap) {
        const sr = subRecipeMap.get(srId);
        if (!sr) continue;

        const batchesNeeded = Math.ceil(batch.portions_needed / sr.yield_portions);
        const batchIngs = subRecipeIngredients.filter((i: any) => i.recipe_id === srId);

        const batchIngredientsList: ForecastBatch["ingredients"] = [];

        for (const ing of batchIngs) {
          const prepLoss = 1 + (Number(ing.prep_loss_pct || 0) / 100);
          const qtyPerBatch = Number(ing.quantity) * prepLoss;
          const totalQty = qtyPerBatch * batchesNeeded;

          batchIngredientsList.push({
            product_name: (ing.products as any)?.display_name || (ing.products as any)?.name || "Unknown",
            qty_per_batch: Math.round(qtyPerBatch * 100) / 100,
            total_qty: Math.round(totalQty * 100) / 100,
            unit: ing.unit,
          });

          // Also add to global ingredient map
          const key = `${ing.product_id}|${ing.unit}`;
          if (ingredientMap.has(key)) {
            ingredientMap.get(key)!.total_qty += totalQty;
          } else {
            const prod = ing.products as any;
            ingredientMap.set(key, {
              product_name: prod?.display_name || prod?.name || "Unknown",
              total_qty: totalQty,
              unit: ing.unit,
            });
          }
        }

        batches.push({
          recipe_id: srId,
          recipe_name: sr.name,
          batches_needed: batchesNeeded,
          yield_portions: sr.yield_portions,
          notes: sr.notes,
          ingredients: batchIngredientsList.sort((a, b) => a.product_name.localeCompare(b.product_name)),
        });
      }

      const ingredients = [...ingredientMap.entries()]
        .map(([key, v]) => ({
          product_id: key.split("|")[0],
          product_name: v.product_name,
          total_qty: Math.round(v.total_qty * 100) / 100,
          unit: v.unit,
        }))
        .sort((a, b) => a.product_name.localeCompare(b.product_name));

      return { ingredients, batches };
    },
    enabled: forecastItems.length > 0,
  });
}
