import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// This edge function receives webhook payloads from Zapier/Make
// containing invoice data extracted from forwarded emails.
// Zapier/Make workflow: Email received → Extract attachment → Send to this webhook
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey);

    const body = await req.json();

    // Expected payload from Zapier/Make:
    // { supplier_name, invoice_date, total_amount, vat_amount, category, location, invoice_number, notes, attachment_base64, attachment_filename }
    const {
      supplier_name,
      invoice_date,
      total_amount,
      vat_amount,
      category,
      location,
      invoice_number,
      notes,
      attachment_base64,
      attachment_filename,
    } = body;

    if (!supplier_name || !total_amount) {
      return new Response(JSON.stringify({ error: "Missing required fields: supplier_name, total_amount" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Match supplier by name
    const { data: suppliers } = await supabase
      .from("suppliers")
      .select("id, default_category")
      .ilike("name", `%${supplier_name}%`)
      .limit(1);

    let supplierId = suppliers?.[0]?.id;
    const defaultCategory = suppliers?.[0]?.default_category;

    // If supplier not found, create one
    if (!supplierId) {
      const { data: newSupplier, error: createErr } = await supabase
        .from("suppliers")
        .insert({ name: supplier_name })
        .select("id")
        .single();
      if (createErr) throw createErr;
      supplierId = newSupplier.id;
    }

    // Upload attachment if provided
    let attachmentUrl: string | undefined;
    if (attachment_base64 && attachment_filename) {
      const ext = attachment_filename.split(".").pop() || "pdf";
      const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const bytes = Uint8Array.from(atob(attachment_base64), (c) => c.charCodeAt(0));
      const { error: uploadErr } = await supabase.storage
        .from("invoice-attachments")
        .upload(path, bytes);
      if (!uploadErr) attachmentUrl = path;
    }

    // Create purchase
    const { data: purchase, error: insertErr } = await supabase
      .from("purchases")
      .insert({
        supplier_id: supplierId,
        location: location || "unknown",
        invoice_date: invoice_date || new Date().toISOString().split("T")[0],
        total_amount: parseFloat(total_amount),
        vat_amount: vat_amount ? parseFloat(vat_amount) : null,
        category: category || defaultCategory || "Other",
        invoice_number: invoice_number || null,
        notes: notes ? `[Email] ${notes}` : "[Email] Auto-imported from email",
        status: "received",
        attachment_url: attachmentUrl,
      })
      .select()
      .single();

    if (insertErr) throw insertErr;

    console.log(`Created purchase from email: ${supplierId} - ${total_amount} DKK`);
    return new Response(JSON.stringify({ success: true, purchase_id: purchase.id }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("receive-invoice-email error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
