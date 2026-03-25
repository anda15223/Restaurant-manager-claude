import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const { command, cost_centers, line_items } = await req.json();
    if (!command) throw new Error("No command provided");

    const ccNames = (cost_centers || []).map((cc: any) => cc.name).join(", ");
    const linesSummary = (line_items || []).map((li: any, i: number) =>
      `[${i}] "${li.description}" total=${li.total_price ?? 0}`
    ).join("\n");

    const systemPrompt = `You are a cost allocation assistant for a restaurant invoice system.

Available cost centers: ${ccNames}

Current line items:
${linesSummary}

The user will give a natural language command to allocate invoice lines to cost centers.

RULES:
1. Match cost center names flexibly (e.g., "Helsingør" matches "Storage / The Fish Project Helsingør", "Zoo" matches "Storage / The Fish Project Zoo", "Gaia" or "Aarhus" matches "Gaia Aarhus", "Bistro" matches "Storage / The Fish Bistro", "Reffen" matches "Storage / The Fish Project Reffen", "Festival" matches "Festival").
2. For "all to X" commands: assign all lines to that cost center.
3. For percentage splits like "70% X 30% Y": duplicate each line, split the total_price by the percentages, assign each part to the respective cost center.
4. For "move X to Y" commands: find lines whose description contains X and assign them to cost center Y.
5. Return the result using the allocate_lines tool.`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: command },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "allocate_lines",
              description: "Update line item cost center allocations. Return the full new list of line items with their cost_center_name set.",
              parameters: {
                type: "object",
                properties: {
                  lines: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        description: { type: "string" },
                        quantity: { type: "number" },
                        unit: { type: "string" },
                        unit_price: { type: "number" },
                        total_price: { type: "number" },
                        cost_center_name: { type: "string", description: "The cost center name to allocate this line to" },
                      },
                      required: ["description", "total_price", "cost_center_name"],
                      additionalProperties: false,
                    },
                  },
                  message: { type: "string", description: "A short confirmation message describing what was done" },
                },
                required: ["lines", "message"],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "allocate_lines" } },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error("AI gateway error:", response.status, errText);
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded, try again shortly." }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "AI usage limit reached." }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      throw new Error(`AI error: ${response.status}`);
    }

    const result = await response.json();
    const toolCall = result.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall?.function?.arguments) {
      throw new Error("AI did not return structured data");
    }

    const parsed = JSON.parse(toolCall.function.arguments);

    return new Response(JSON.stringify({ success: true, data: parsed }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("allocate-costs error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
