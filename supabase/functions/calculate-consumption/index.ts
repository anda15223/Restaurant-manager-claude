import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Auth check
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing auth" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey);

    // Verify caller role
    const anonClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await anonClient.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Check role
    const { data: roles } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id);
    const userRoles = (roles || []).map((r: any) => r.role);
    if (!userRoles.some((r: string) => ["admin", "manager", "super_admin"].includes(r))) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const { date, location, date_from, date_to } = body;

    // Support single date or date range
    const startDate = date_from || date;
    const endDate = date_to || date;

    if (!startDate || !location) {
      return new Response(
        JSON.stringify({ error: "date (or date_from) and location are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`Calculating theoretical consumption for ${location} from ${startDate} to ${endDate}`);

    // 1. Fetch sales_item_lines for the date range + location
    const { data: salesLines, error: salesErr } = await supabase
      .from("sales_item_lines")
      .select("id, date, menu_item_id, quantity, pos_item_name, location")
      .eq("location", location)
      .gte("date", startDate)
      .lte("date", endDate)
      .not("menu_item_id", "is", null);

    if (salesErr) throw salesErr;
    if (!salesLines || salesLines.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          message: "No linked sales lines found for the period",
          processed: 0,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`Found ${salesLines.length} sales lines with menu_item links`);

    // 2. Get unique menu_item_ids and fetch their recipe links
    const menuItemIds = [...new Set(salesLines.map((s: any) => s.menu_item_id))];
    const { data: menuItems, error: miErr } = await supabase
      .from("menu_items")
      .select("id, name, recipe_id")
      .in("id", menuItemIds)
      .not("recipe_id", "is", null);

    if (miErr) throw miErr;
    if (!menuItems || menuItems.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          message: "No menu items have linked recipes",
          processed: 0,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Map: menu_item_id → recipe_id
    const menuToRecipe = new Map<string, string>();
    for (const mi of menuItems) {
      menuToRecipe.set(mi.id, mi.recipe_id);
    }

    console.log(`${menuItems.length} menu items have linked recipes`);

    // 3. Fetch recipe ingredients for all relevant recipes
    const recipeIds = [...new Set(menuItems.map((m: any) => m.recipe_id))];
    const { data: ingredients, error: ingErr } = await supabase
      .from("recipe_ingredients")
      .select("id, recipe_id, product_id, quantity, unit, prep_loss_pct")
      .in("recipe_id", recipeIds);

    if (ingErr) throw ingErr;
    if (!ingredients || ingredients.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          message: "Recipes have no ingredients defined",
          processed: 0,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Map: recipe_id → ingredient[]
    const recipeIngredients = new Map<string, any[]>();
    for (const ing of ingredients) {
      if (!recipeIngredients.has(ing.recipe_id)) {
        recipeIngredients.set(ing.recipe_id, []);
      }
      recipeIngredients.get(ing.recipe_id)!.push(ing);
    }

    console.log(`Loaded ${ingredients.length} ingredients across ${recipeIds.length} recipes`);

    // 4. Fetch latest avg_unit_cost for costing
    const productIds = [...new Set(ingredients.map((i: any) => i.product_id))];

    // Get cost center id for the location
    const { data: costCenters } = await supabase
      .from("cost_centers")
      .select("id")
      .eq("name", location)
      .limit(1);

    const locationCostCenterId = costCenters?.[0]?.id;

    // Get avg costs from inventory_balances
    let costMap = new Map<string, number>();
    if (locationCostCenterId) {
      const { data: balances } = await supabase
        .from("inventory_balances")
        .select("product_id, avg_unit_cost")
        .eq("location_id", locationCostCenterId)
        .in("product_id", productIds);

      if (balances) {
        for (const b of balances) {
          if (b.avg_unit_cost) costMap.set(b.product_id, Number(b.avg_unit_cost));
        }
      }
    }

    // 5. Aggregate consumption: group by (date, product_id, recipe_id, menu_item_id)
    type ConsumptionKey = string;
    interface ConsumptionEntry {
      date: string;
      product_id: string;
      recipe_id: string;
      menu_item_id: string;
      quantity_used: number;
      unit: string;
      location: string;
    }

    const consumptionMap = new Map<ConsumptionKey, ConsumptionEntry>();

    let processedSalesLines = 0;

    for (const sale of salesLines) {
      const recipeId = menuToRecipe.get(sale.menu_item_id);
      if (!recipeId) continue;

      const ings = recipeIngredients.get(recipeId);
      if (!ings) continue;

      processedSalesLines++;

      for (const ing of ings) {
        // Calculate effective quantity with prep loss
        const prepLossFactor = 1 + (Number(ing.prep_loss_pct || 0) / 100);
        const qtyPerPortion = Number(ing.quantity) * prepLossFactor;
        const totalQty = qtyPerPortion * Number(sale.quantity);

        const key = `${sale.date}|${ing.product_id}|${recipeId}|${sale.menu_item_id}`;

        if (consumptionMap.has(key)) {
          consumptionMap.get(key)!.quantity_used += totalQty;
        } else {
          consumptionMap.set(key, {
            date: sale.date,
            product_id: ing.product_id,
            recipe_id: recipeId,
            menu_item_id: sale.menu_item_id,
            quantity_used: totalQty,
            unit: ing.unit,
            location: location,
          });
        }
      }
    }

    console.log(`Aggregated ${consumptionMap.size} consumption entries from ${processedSalesLines} sales lines`);

    // 6. Delete existing theoretical_consumption for this date range + location (idempotent)
    const { error: delErr } = await supabase
      .from("theoretical_consumption")
      .delete()
      .eq("location", location)
      .eq("calculation_source", "recipe")
      .gte("date", startDate)
      .lte("date", endDate);

    if (delErr) {
      console.error("Error deleting old consumption:", delErr);
      throw delErr;
    }

    // 7. Insert theoretical_consumption rows
    const consumptionRows = [...consumptionMap.values()].map((c) => {
      const unitCost = costMap.get(c.product_id) || null;
      const totalCost = unitCost ? unitCost * c.quantity_used : null;
      return {
        date: c.date,
        product_id: c.product_id,
        recipe_id: c.recipe_id,
        menu_item_id: c.menu_item_id,
        quantity_used: Math.round(c.quantity_used * 10000) / 10000, // 4 decimal precision
        unit: c.unit,
        unit_cost: unitCost,
        total_cost: totalCost ? Math.round(totalCost * 100) / 100 : null,
        location: c.location,
        calculation_source: "recipe",
      };
    });

    if (consumptionRows.length > 0) {
      // Insert in batches of 500
      for (let i = 0; i < consumptionRows.length; i += 500) {
        const batch = consumptionRows.slice(i, i + 500);
        const { error: insErr } = await supabase
          .from("theoretical_consumption")
          .insert(batch);
        if (insErr) {
          console.error("Error inserting consumption batch:", insErr);
          throw insErr;
        }
      }
      console.log(`Inserted ${consumptionRows.length} theoretical consumption records`);
    }

    // 8. Post inventory_movements for sale_usage (if cost center found)
    let movementsPosted = 0;
    if (locationCostCenterId) {
      // Delete existing sale_usage movements for this date range + location (idempotent)
      // We use reference_type = 'theoretical_consumption' to identify these
      const { error: delMovErr } = await supabase
        .from("inventory_movements")
        .delete()
        .eq("location_id", locationCostCenterId)
        .eq("movement_type", "sale_usage")
        .eq("reference_type", "theoretical_consumption")
        .gte("created_at", `${startDate}T00:00:00`)
        .lte("created_at", `${endDate}T23:59:59`);

      if (delMovErr) {
        console.warn("Could not delete old sale_usage movements:", delMovErr.message);
        // Non-fatal, continue
      }

      // Aggregate consumption by (date, product_id) for movements
      // (movements don't need recipe/menu granularity)
      const movementAgg = new Map<string, { product_id: string; qty: number; unit: string; date: string }>();
      for (const c of consumptionMap.values()) {
        const mKey = `${c.date}|${c.product_id}`;
        if (movementAgg.has(mKey)) {
          movementAgg.get(mKey)!.qty += c.quantity_used;
        } else {
          movementAgg.set(mKey, {
            product_id: c.product_id,
            qty: c.quantity_used,
            unit: c.unit,
            date: c.date,
          });
        }
      }

      // Get unit IDs for the units used
      const unitCodes = [...new Set([...movementAgg.values()].map((m) => m.unit))];
      const { data: units } = await supabase
        .from("units")
        .select("id, code")
        .in("code", unitCodes);

      const unitMap = new Map<string, string>();
      if (units) {
        for (const u of units) unitMap.set(u.code, u.id);
      }

      // Create missing units
      for (const code of unitCodes) {
        if (!unitMap.has(code)) {
          const { data: newUnit, error: unitErr } = await supabase
            .from("units")
            .insert({ code, description: `Auto-created for recipe consumption` })
            .select("id")
            .single();
          if (!unitErr && newUnit) {
            unitMap.set(code, newUnit.id);
            console.log(`Auto-created unit: ${code}`);
          }
        }
      }

      // Build movement rows (negative qty for outgoing)
      const movementRows: any[] = [];
      for (const m of movementAgg.values()) {
        const unitId = unitMap.get(m.unit);
        if (!unitId) {
          console.warn(`Skipping movement for product ${m.product_id}: no unit_id for ${m.unit}`);
          continue;
        }

        const unitCost = costMap.get(m.product_id) || null;
        movementRows.push({
          location_id: locationCostCenterId,
          product_id: m.product_id,
          qty: -Math.round(m.qty * 10000) / 10000, // Negative for outgoing
          unit_id: unitId,
          unit_cost: unitCost,
          movement_type: "sale_usage",
          reference_type: "theoretical_consumption",
          created_by: user.id,
          created_at: `${m.date}T12:00:00+00:00`, // Midday on the sales date
        });
      }

      if (movementRows.length > 0) {
        for (let i = 0; i < movementRows.length; i += 500) {
          const batch = movementRows.slice(i, i + 500);
          const { error: movInsErr } = await supabase
            .from("inventory_movements")
            .insert(batch);
          if (movInsErr) {
            console.error("Error inserting movements:", movInsErr);
            // Non-fatal for the overall operation
          } else {
            movementsPosted += batch.length;
          }
        }
        console.log(`Posted ${movementsPosted} sale_usage inventory movements`);
      }
    } else {
      console.warn(`No cost center found for location "${location}" — skipping inventory movements`);
    }

    const summary = {
      success: true,
      location,
      date_from: startDate,
      date_to: endDate,
      sales_lines_found: salesLines.length,
      sales_lines_with_recipes: processedSalesLines,
      consumption_records_created: consumptionRows.length,
      inventory_movements_posted: movementsPosted,
    };

    console.log("Summary:", JSON.stringify(summary));

    return new Response(JSON.stringify(summary), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("Error:", err);
    return new Response(
      JSON.stringify({ error: err.message || "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
