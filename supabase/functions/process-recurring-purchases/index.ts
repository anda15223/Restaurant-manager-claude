import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey);

    const today = new Date().toISOString().split("T")[0];

    // Fetch active recurring purchases that are due
    const { data: recurring, error: fetchErr } = await supabase
      .from("recurring_purchases")
      .select("*, suppliers(name)")
      .eq("is_active", true)
      .lte("next_due_date", today);

    if (fetchErr) throw fetchErr;
    if (!recurring || recurring.length === 0) {
      return new Response(JSON.stringify({ message: "No recurring purchases due", created: 0 }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let created = 0;
    for (const rec of recurring) {
      // Create the purchase
      const { error: insertErr } = await supabase.from("purchases").insert({
        supplier_id: rec.supplier_id,
        location: rec.location,
        invoice_date: today,
        total_amount: rec.total_amount,
        vat_amount: rec.vat_amount,
        category: rec.category,
        notes: rec.notes ? `[Auto] ${rec.notes}` : "[Auto] Recurring purchase",
        status: "received",
        created_by: rec.created_by,
      });

      if (insertErr) {
        console.error(`Failed to create purchase for recurring ${rec.id}:`, insertErr);
        continue;
      }

      // Calculate next due date
      let nextDue = new Date(rec.next_due_date);
      if (rec.frequency === "weekly") {
        nextDue.setDate(nextDue.getDate() + 7);
      } else if (rec.frequency === "biweekly") {
        nextDue.setDate(nextDue.getDate() + 14);
      } else if (rec.frequency === "monthly") {
        nextDue.setMonth(nextDue.getMonth() + 1);
      }

      await supabase
        .from("recurring_purchases")
        .update({
          last_created_at: today,
          next_due_date: nextDue.toISOString().split("T")[0],
        })
        .eq("id", rec.id);

      created++;
    }

    console.log(`Created ${created} recurring purchases`);
    return new Response(JSON.stringify({ success: true, created }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("process-recurring error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
