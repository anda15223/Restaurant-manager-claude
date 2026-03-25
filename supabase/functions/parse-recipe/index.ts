import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { text, products } = await req.json();
    if (!text) throw new Error("No recipe text provided");

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    // Build product list for matching
    const productList = (products || [])
      .map((p: any) => `${p.name}${p.display_name ? ` (${p.display_name})` : ""}${p.base_unit ? ` [${p.base_unit}]` : ""} — id:${p.id}`)
      .join("\n");

    const systemPrompt = `You are a recipe parser for a restaurant inventory system. Parse the given recipe text into structured data.

Return a JSON object with:
- ingredients: array of { raw_text, name, qty (number), unit (string), suggested_product_id (string or null), confidence (0-1) }
- instructions: array of strings (step-by-step preparation)
- notes: array of strings (important notes, temperature requirements, tips)

For suggested_product_id, try to match each ingredient to one of these inventory products (use the id value):
${productList || "No products available"}

Matching rules:
- Match by similar name (flour→Flour, natron→Sodium Bicarbonate, etc.)
- Set confidence 0.9+ for exact/near-exact matches
- Set confidence 0.5-0.8 for partial matches
- Set null if no reasonable match
- Always normalize quantities to numbers (e.g. "4,5" → 4.5, "1/2" → 0.5)
- Keep the original unit as written (g, kg, ml, L, can, tbsp, etc.)

Important: Return ONLY valid JSON, no markdown.`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `Parse this recipe:\n\n${text}` },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "parse_recipe",
              description: "Return structured recipe data",
              parameters: {
                type: "object",
                properties: {
                  ingredients: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        raw_text: { type: "string" },
                        name: { type: "string" },
                        qty: { type: "number" },
                        unit: { type: "string" },
                        suggested_product_id: { type: "string", nullable: true },
                        confidence: { type: "number" },
                      },
                      required: ["raw_text", "name", "qty", "unit", "confidence"],
                    },
                  },
                  instructions: { type: "array", items: { type: "string" } },
                  notes: { type: "array", items: { type: "string" } },
                },
                required: ["ingredients", "instructions", "notes"],
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "parse_recipe" } },
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limited, please try again shortly." }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "AI credits exhausted. Add funds in Settings." }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const t = await response.text();
      console.error("AI gateway error:", response.status, t);
      throw new Error("AI parsing failed");
    }

    const data = await response.json();
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall) throw new Error("No structured response from AI");

    const parsed = JSON.parse(toolCall.function.arguments);

    return new Response(JSON.stringify(parsed), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("parse-recipe error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
