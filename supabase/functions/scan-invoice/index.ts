import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const EXTRACTION_VERSION = "v10";
const MODEL = "google/gemini-2.5-flash";

/**
 * Post-processing: auto-recover missing VAT/subtotal/total using 25% Danish VAT.
 * Handles cases where OCR fails to read one or more of the three financial totals.
 */
function recoverFinancials(extracted: any): void {
  const sub = extracted.subtotal;
  const vat = extracted.vat_amount;
  const total = extracted.total_amount;
  const lineSum = (extracted.line_items || []).reduce((s: number, li: any) => s + (li.total_price || 0), 0);

  // Case 1: Have subtotal but missing VAT → calculate 25%
  if (sub != null && sub > 0 && (vat == null || vat === 0)) {
    extracted.vat_amount = Math.round(sub * 0.25 * 100) / 100;
    if (total == null || total === 0) {
      extracted.total_amount = Math.round((sub + extracted.vat_amount) * 100) / 100;
    }
    console.log("VAT recovered from subtotal:", { subtotal: sub, vat: extracted.vat_amount, total: extracted.total_amount });
    return;
  }

  // Case 2: Have total but missing subtotal and VAT → reverse 25%
  if (total != null && total > 0 && (sub == null || sub === 0) && (vat == null || vat === 0)) {
    extracted.subtotal = Math.round((total / 1.25) * 100) / 100;
    extracted.vat_amount = Math.round((total - extracted.subtotal) * 100) / 100;
    console.log("Subtotal+VAT recovered from total:", { subtotal: extracted.subtotal, vat: extracted.vat_amount, total });
    return;
  }

  // Case 3: Have total and subtotal but missing VAT → difference
  if (total != null && total > 0 && sub != null && sub > 0 && (vat == null || vat === 0)) {
    extracted.vat_amount = Math.round((total - sub) * 100) / 100;
    console.log("VAT recovered as total-subtotal:", { subtotal: sub, vat: extracted.vat_amount, total });
    return;
  }

  // Case 4: Have total and VAT but missing subtotal
  if (total != null && total > 0 && vat != null && vat > 0 && (sub == null || sub === 0)) {
    extracted.subtotal = Math.round((total - vat) * 100) / 100;
    console.log("Subtotal recovered as total-vat:", { subtotal: extracted.subtotal, vat, total });
    return;
  }

  // Case 5: Nothing extracted but we have line items → use line sum as subtotal
  if ((sub == null || sub === 0) && (total == null || total === 0) && lineSum > 0) {
    extracted.subtotal = Math.round(lineSum * 100) / 100;
    extracted.vat_amount = Math.round(lineSum * 0.25 * 100) / 100;
    extracted.total_amount = Math.round((lineSum + extracted.vat_amount) * 100) / 100;
    console.log("All financials recovered from line sum:", { subtotal: extracted.subtotal, vat: extracted.vat_amount, total: extracted.total_amount });
    return;
  }
}

function buildImageContent(images: { base64: string; mimeType: string }[]): any[] {
  return images.map((img) => ({
    type: "image_url",
    image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
  }));
}

function buildRequestBody(images: { base64: string; mimeType: string }[], systemPrompt: string, isRetry: boolean) {
  const userText = isRetry
    ? `Your previous extraction had errors. Please re-extract with extreme care. This invoice has ${images.length} page(s). Read EVERY column header and match each cell to its correct column. Verify every number. You MUST use the extract_invoice tool.`
    : `Extract all invoice data from this ${images.length}-page invoice. Read it as a STRUCTURED TABLE — identify column headers first, then extract each row cell-by-cell under its correct column. You MUST use the extract_invoice tool.`;

  return {
    model: MODEL,
    messages: [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: [
          { type: "text", text: userText },
          ...buildImageContent(images),
        ],
      },
    ],
    tools: [
      {
        type: "function",
        function: {
          name: "extract_invoice",
          description: "Extract structured invoice data from a Danish invoice table",
          parameters: {
            type: "object",
            properties: {
              supplier_name: { type: "string", description: "Supplier/vendor company name" },
              supplier_cvr: { type: "string", description: "Supplier CVR number (8-digit Danish business registration)" },
              invoice_number: { type: "string", description: "Invoice/faktura number" },
              invoice_date: { type: "string", description: "Invoice date in YYYY-MM-DD format" },
              currency: { type: "string", description: "Currency code, default DKK" },
              subtotal: { type: "number", description: "Subtotal before VAT (I alt ekskl. moms) — this is the NET total" },
              vat_amount: { type: "number", description: "VAT/moms amount (Momsbeløb)" },
              total_amount: { type: "number", description: "Total including VAT (I alt inkl. moms)" },
              category: { type: "string", description: "Best matching category", enum: ["Fish", "Buns", "Packaging", "Oil", "Cleaning", "Beverages", "Condiments", "Produce", "Equipment", "Other"] },
              notes: { type: "string", description: "Any additional notes or payment terms" },
              line_items: {
                type: "array",
                description: "Every product line from ALL pages, extracted column-by-column",
                items: {
                  type: "object",
                  properties: {
                    product_code: { type: "string", description: "Product/item number from the Nummer/Varenr column" },
                    description: { type: "string", description: "EXACT product name as printed — copy character-by-character including æøå" },
                    quantity: { type: "number", description: "Quantity from the Antal column. Danish format: 1,500 with unit KG = 1.5 kg, 40,000 with unit BG = 40 BG" },
                    unit: { type: "string", description: "Unit EXACTLY as printed: KG, STK, BG, SA, DÅSE, KASSE, KRT, BAKKE, PAKKE, BDT, DS, FL, BO, PS, POSE, PK, LITER, KOLLI" },
                    unit_price: { type: "number", description: "Unit price excl. VAT from the Enhedspris column. Read ALL digits carefully." },
                    discount: { type: "number", description: "Discount amount (Rabat/Rabatbeløb) for this line. 0 if no discount." },
                    total_price: { type: "number", description: "Line total excl. VAT from the Linjebeløb column. This is AFTER discount. Read ALL digits carefully." },
                    gross_weight: { type: "number", description: "Gross/Brutto weight in kg if present on the line (often labeled 'B:' or 'Brutto'). null if not available." },
                    net_weight: { type: "number", description: "Net/Netto weight in kg if present on the line (often labeled 'N:' or 'Netto'). This is usable weight after defrost/cleaning. null if not available." },
                  },
                  required: ["description", "quantity", "unit", "unit_price", "total_price"],
                  additionalProperties: false,
                },
              },
              confidence: {
                type: "object",
                properties: {
                  supplier_name: { type: "number" },
                  invoice_date: { type: "number" },
                  total_amount: { type: "number" },
                  line_items: { type: "number" },
                },
                additionalProperties: false,
              },
            },
            required: ["supplier_name", "total_amount", "line_items", "confidence", "subtotal", "vat_amount"],
            additionalProperties: false,
          },
        },
      },
    ],
    tool_choice: { type: "function", function: { name: "extract_invoice" } },
  };
}

async function callAI(apiKey: string, body: any): Promise<any> {
  const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text();
    console.error("AI gateway error:", response.status, errText);
    if (response.status === 429) throw { status: 429, message: "Rate limit exceeded, please try again shortly." };
    if (response.status === 402) throw { status: 402, message: "AI usage limit reached." };
    throw { status: response.status, message: `AI gateway error: ${response.status}` };
  }

  return response.json();
}

function extractToolCallJson(result: any): any {
  const toolCall = result.choices?.[0]?.message?.tool_calls?.[0];
  if (!toolCall?.function?.arguments) throw new Error("AI did not return structured data");
  return JSON.parse(toolCall.function.arguments);
}

// Post-extraction validation — flags suspicious lines with confidence and suggestions
interface ValidationFlag {
  line_index: number;
  type: "error" | "warning";
  message: string;
  field?: string;
}

interface RowValidation {
  line_index: number;
  confidence: number;
  mismatch_contribution: number;
  suggestions: { field: string; extracted: string; suggested: string; reason: string }[];
}

const WHOLE_UNITS = new Set(["STK", "BG", "SA", "DÅSE", "DASE", "KASSE", "KRT", "BAKKE", "PAKKE", "BDT", "DS", "FL", "BO", "PS", "POSE", "PK", "LITER", "BØTTE", "BOTTE", "GL", "SP", "RL", "ARK", "POS"]);

// Danish unit normalization dictionary (built-in fallback)
const UNIT_DICTIONARY: Record<string, { normalized: string; category: string }> = {
  "KG": { normalized: "kg", category: "weight" },
  "G": { normalized: "g", category: "weight" },
  "L": { normalized: "liter", category: "volume" },
  "ML": { normalized: "ml", category: "volume" },
  "STK": { normalized: "piece", category: "count" },
  "BG": { normalized: "bag", category: "package" },
  "KRT": { normalized: "carton", category: "carton" },
  "KASSE": { normalized: "case", category: "case" },
  "BAKKE": { normalized: "tray", category: "tray" },
  "DÅSE": { normalized: "can", category: "can" },
  "DASE": { normalized: "can", category: "can" },
  "PAKKE": { normalized: "pack", category: "pack" },
  "PK": { normalized: "pack", category: "pack" },
  "BO": { normalized: "bottle", category: "bottle" },
  "FL": { normalized: "bottle", category: "bottle" },
  "GL": { normalized: "jar", category: "jar" },
  "SP": { normalized: "bucket", category: "bucket" },
  "BDT": { normalized: "bunch", category: "bunch" },
  "SA": { normalized: "sack", category: "sack" },
  "POS": { normalized: "portion", category: "count" },
  "PS": { normalized: "piece", category: "count" },
  "POSE": { normalized: "bag", category: "package" },
  "DK": { normalized: "can", category: "can" },
  "DS": { normalized: "can", category: "can" },
  "SÆK": { normalized: "sack", category: "sack" },
  "LITER": { normalized: "liter", category: "volume" },
  "KS": { normalized: "case", category: "case" },
  "BK": { normalized: "tray", category: "tray" },
  "PKG": { normalized: "pack", category: "pack" },
  "BT": { normalized: "bottle", category: "bottle" },
  "ÆSK": { normalized: "box", category: "package" },
  "RL": { normalized: "roll", category: "roll" },
  "ARK": { normalized: "sheet", category: "sheet" },
  "BØTTE": { normalized: "tub", category: "tub" },
  "BOTTE": { normalized: "tub", category: "tub" },
  "KOLLI": { normalized: "kolli", category: "package" },
  "KOL": { normalized: "kolli", category: "package" },
};

function normalizeUnitFromDict(rawUnit: string): { normalized_unit: string; unit_category: string } | null {
  const upper = rawUnit.trim().toUpperCase();
  const entry = UNIT_DICTIONARY[upper];
  if (entry) return { normalized_unit: entry.normalized, unit_category: entry.category };
  return null;
}

/** Detect if a line is a discount/rabat line */
function isDiscountLine(line: any): boolean {
  const desc = (line.description || "").toLowerCase().trim();
  return /^(rabat|samlet\s*rabat|mængderabat|discount|total\s*rabat)/.test(desc) ||
         (line.product_code || "").toUpperCase() === "RABAT";
}

function validateExtraction(extracted: any): { flags: ValidationFlag[]; corrected: boolean; row_validations: RowValidation[] } {
  const flags: ValidationFlag[] = [];
  const rowValidations: RowValidation[] = [];
  const lines = extracted.line_items || [];
  let corrected = false;

  // ─── Pre-pass: normalize discount/rabat lines ───
  lines.forEach((line: any) => {
    if (isDiscountLine(line)) {
      // Ensure product_code is always "RABAT"
      line.product_code = "RABAT";
      // Ensure total_price is negative
      if (line.total_price != null && line.total_price > 0) {
        line.total_price = -line.total_price;
        corrected = true;
      }
      // Ensure unit_price is also negative if total is negative
      if (line.unit_price != null && line.unit_price > 0 && line.total_price != null && line.total_price < 0) {
        line.unit_price = -line.unit_price;
      }
    }
  });

  const lineSum = lines.reduce((s: number, li: any) => s + (li.total_price || 0), 0);
  const subtotal = extracted.subtotal;

  lines.forEach((line: any, i: number) => {
    let confidenceDeductions = 0;
    const suggestions: RowValidation["suggestions"] = [];

    // ─── Discount lines get high confidence, skip detailed validation ───
    if (isDiscountLine(line)) {
      rowValidations.push({
        line_index: i,
        confidence: 95,
        mismatch_contribution: 0,
        suggestions: [],
      });
      return;
    }

    // ─── Unit normalization ───
    if (line.unit) {
      const rawUnit = line.unit.trim();
      line.raw_unit = rawUnit;
      const norm = normalizeUnitFromDict(rawUnit);
      if (norm) {
        line.normalized_unit = norm.normalized_unit;
        line.unit_category = norm.unit_category;
      } else {
        line.normalized_unit = null;
        line.unit_category = null;
        flags.push({
          line_index: i, type: "warning",
          message: `Unknown unit "${rawUnit}" — not in dictionary. Needs admin review.`,
          field: "unit",
        });
        confidenceDeductions += 10;
      }
    } else {
      line.raw_unit = null;
      line.normalized_unit = null;
      line.unit_category = null;
    }
    
    // ─── Arithmetic check: accept BOTH formulas ───
    //   A: qty × price - discount = total
    //   B: qty × price = total (discount is informational)
    const TOLERANCE = 0.05;
    if (line.quantity != null && line.unit_price != null && line.total_price != null) {
      const discount = line.discount || 0;
      const expectedWithDiscount = Math.round((line.quantity * line.unit_price - discount) * 100) / 100;
      const expectedNoDiscount = Math.round(line.quantity * line.unit_price * 100) / 100;
      const diffWithDiscount = Math.abs(expectedWithDiscount - line.total_price);
      const diffNoDiscount = Math.abs(expectedNoDiscount - line.total_price);

      if (diffWithDiscount > TOLERANCE && diffNoDiscount > TOLERANCE) {
        const bestDiff = Math.min(diffWithDiscount, diffNoDiscount);
        flags.push({
          line_index: i, type: "warning",
          message: `Math: ${line.quantity} × ${line.unit_price}${discount ? ` (disc ${discount})` : ""} — closest expected differs by Δ${bestDiff.toFixed(2)}`,
          field: "total_price",
        });
        confidenceDeductions += 20;
      }
    }

    // ─── Unit confusion (40 BG → 4 KG) ───
    if (line.unit === "KG" && line.total_price != null && line.unit_price != null && line.unit_price > 0) {
      const impliedQty = Math.round((line.total_price / line.unit_price) * 1000) / 1000;
      if (line.quantity != null && Math.abs(impliedQty - line.quantity) > 0.5) {
        // Try ×10 with BG
        const qty10 = line.quantity * 10;
        const expected10 = Math.round(qty10 * line.unit_price * 100) / 100;
        if (Math.abs(expected10 - line.total_price) < 0.10) {
          flags.push({
            line_index: i, type: "error",
            message: `Unit confusion: ${line.quantity} KG likely should be ${qty10} BG (×10 matches total)`,
            field: "quantity",
          });
          suggestions.push({
            field: "quantity+unit",
            extracted: `${line.quantity} KG`,
            suggested: `${qty10} BG`,
            reason: `${qty10} × ${line.unit_price} = ${expected10.toFixed(2)} ✓`,
          });
          confidenceDeductions += 30;
        } else {
          flags.push({
            line_index: i, type: "error",
            message: `Quantity mismatch: total ÷ price = ${impliedQty}, but qty is ${line.quantity}`,
            field: "quantity",
          });
          confidenceDeductions += 20;
        }
      }
    }

    // ─── Decimal shift (47.00 → 4.71) ───
    if (line.unit_price != null && line.total_price != null && line.quantity != null && line.quantity > 0) {
      const currentExpected = Math.round(line.quantity * line.unit_price * 100) / 100;
      const currentDiff = Math.abs(currentExpected - line.total_price);

      for (const factor of [10, 100, 0.1]) {
        const adjusted = Math.round(line.unit_price * factor * 100) / 100;
        const adjustedExpected = Math.round(line.quantity * adjusted * 100) / 100;
        const adjustedDiff = Math.abs(adjustedExpected - line.total_price);

        if (currentDiff > 1.0 && adjustedDiff < 0.10) {
          flags.push({
            line_index: i, type: "error",
            message: `Decimal shift: unit_price ${line.unit_price} → ${adjusted} (×${factor}) matches total`,
            field: "unit_price",
          });
          suggestions.push({
            field: "unit_price",
            extracted: String(line.unit_price),
            suggested: String(adjusted),
            reason: `${line.quantity} × ${adjusted} = ${line.total_price} ✓`,
          });
          // Auto-correct
          line.unit_price = adjusted;
          corrected = true;
          confidenceDeductions += 25;
          break;
        }
      }
    }

    // ─── Whole unit with fractional qty ───
    const unit = (line.unit || "").toUpperCase();
    if (WHOLE_UNITS.has(unit) && line.quantity != null && line.quantity !== Math.floor(line.quantity)) {
      flags.push({
        line_index: i, type: "warning",
        message: `Unit ${unit} typically has whole quantities, got ${line.quantity}`,
        field: "quantity",
      });
      confidenceDeductions += 10;
    }

    // ─── Missing fields ───
    if (!line.description) { flags.push({ line_index: i, type: "error", message: "Missing description", field: "description" }); confidenceDeductions += 15; }
    if (line.quantity == null) { flags.push({ line_index: i, type: "warning", message: "Missing quantity", field: "quantity" }); confidenceDeductions += 10; }
    if (!line.unit) { flags.push({ line_index: i, type: "warning", message: "Missing unit", field: "unit" }); confidenceDeductions += 5; }

    // ─── Mismatch contribution ───
    let mismatchContribution = 0;
    // ─── Arithmetic check ───
    if (line.quantity != null && line.unit_price != null && line.total_price != null) {
      const expected = Math.round(line.quantity * line.unit_price * 100) / 100;
      mismatchContribution = Math.round((line.total_price - expected) * 100) / 100;
    }

    rowValidations.push({
      line_index: i,
      confidence: Math.max(0, Math.min(100, 100 - confidenceDeductions)),
      mismatch_contribution: mismatchContribution,
      suggestions,
    });
  });

  // ─── Global checks ───
  if (subtotal != null) {
    const recalcSum = lines.reduce((s: number, li: any) => s + (li.total_price || 0), 0);
    const diff = Math.abs(recalcSum - subtotal);
    if (diff > 1.0) {
      // Find which rows contribute most
      const contributors = rowValidations
        .filter(rv => Math.abs(rv.mismatch_contribution) > 0.05)
        .sort((a, b) => Math.abs(b.mismatch_contribution) - Math.abs(a.mismatch_contribution));
      const contributorDesc = contributors.length > 0
        ? ` Most likely rows: ${contributors.slice(0, 5).map(c => `Row ${c.line_index + 1} (${c.mismatch_contribution > 0 ? "+" : ""}${c.mismatch_contribution.toFixed(2)})`).join(", ")}`
        : "";

      flags.push({
        line_index: -1, type: "error",
        message: `Line sum (${recalcSum.toFixed(2)}) ≠ subtotal (${subtotal.toFixed(2)}), diff: ${diff.toFixed(2)} DKK.${contributorDesc}`,
      });
    }
  }

  if (extracted.subtotal != null && extracted.vat_amount != null && extracted.total_amount != null) {
    const expectedTotal = Math.round((extracted.subtotal + extracted.vat_amount) * 100) / 100;
    const diff = Math.abs(expectedTotal - extracted.total_amount);
    if (diff > 0.10) {
      flags.push({
        line_index: -1, type: "error",
        message: `Subtotal (${extracted.subtotal}) + VAT (${extracted.vat_amount}) = ${expectedTotal}, but total is ${extracted.total_amount} (Δ${diff.toFixed(2)})`,
      });
    }
  }

  return { flags, corrected, row_validations: rowValidations };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json();

    // ─── Validate-only mode (for client-side table parser results) ───
    if (body.validate_only && body.extracted) {
      const extracted = body.extracted;
      const validation = validateExtraction(extracted);
      
      console.log("Validate-only mode:", {
        lineCount: extracted.line_items?.length,
        flagCount: validation.flags.length,
        lineSum: extracted.line_items?.reduce((s: number, li: any) => s + (li.total_price || 0), 0)?.toFixed(2),
        extractedSubtotal: extracted.subtotal,
      });

      if (validation.flags.length > 0) {
        console.warn("Validation flags:", JSON.stringify(validation.flags, null, 2));
      }

      return new Response(JSON.stringify({
        success: true,
        validation: {
          flags: validation.flags,
          corrected: validation.corrected,
          row_validations: validation.row_validations,
          line_sum: extracted.line_items?.reduce((s: number, li: any) => s + (li.total_price || 0), 0),
        },
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ─── Full AI extraction mode ───
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const { imageBase64, mimeType, suppliers, pages } = body;

    let images: { base64: string; mimeType: string }[] = [];

    if (pages && Array.isArray(pages) && pages.length > 0) {
      images = pages.map((p: any) => {
        let clean = (p.base64 || "").trim();
        if (clean.includes(",") && clean.startsWith("data:")) clean = clean.split(",")[1];
        clean = clean.replace(/\s/g, "");
        const mime = (p.mimeType || "image/jpeg").startsWith("image/") ? p.mimeType : "image/jpeg";
        return { base64: clean, mimeType: mime };
      });
    } else if (imageBase64) {
      let cleanBase64 = imageBase64.trim();
      if (cleanBase64.includes(",") && cleanBase64.startsWith("data:")) cleanBase64 = cleanBase64.split(",")[1];
      cleanBase64 = cleanBase64.replace(/\s/g, "");
      const detectedMime = mimeType || "image/jpeg";
      const imageMime = detectedMime.startsWith("image/") ? detectedMime : "image/jpeg";
      images = [{ base64: cleanBase64, mimeType: imageMime }];
    } else {
      throw new Error("No file provided");
    }

    console.log("Processing invoice:", { pageCount: images.length, totalBase64Length: images.reduce((s, i) => s + i.base64.length, 0) });

    const supplierList = (suppliers || []).map((s: any) => {
      const parts = [s.name];
      if (s.cvr) parts.push(`CVR: ${s.cvr}`);
      return parts.join(" (") + (s.cvr ? ")" : "");
    }).join(", ");
    const categories = "Fish, Buns, Packaging, Oil, Cleaning, Beverages, Condiments, Produce, Equipment, Other";

    const systemPrompt = `You are a precision invoice data extractor for Danish/Scandinavian wholesale invoices.
You MUST treat the invoice as a STRUCTURED TABLE with FIXED COLUMN POSITIONS. Never guess — read exactly what is printed.

Known suppliers: ${supplierList}
Valid categories: ${categories}

═══════════════════════════════════════════
STEP 1: COLUMN-POSITION TABLE PARSING (CRITICAL)
═══════════════════════════════════════════
This invoice uses a FIXED-WIDTH TABLE GRID. The columns are:
  Col 1 (leftmost): Nummer / Varenr / Produktnr → product_code (5-6 digit number)
  Col 2: Beskrivelse / Varetekst / Produktnavn → description (product name text)
  Col 3: Antal / Mængde → quantity (a number)
  Col 4: Enhed / Enh → unit (2-5 letter code: KG, STK, BG, SA, DÅSE, KASSE, KRT, BAKKE, PAKKE, BDT, DS, FL, BO, PS, POSE, PK, LITER)
  Col 5: Enhedspris ekskl. moms / Pris → unit_price (a price number)
  Col 6: Rabat / Rabatbeløb → discount (may be empty or absent)
  Col 7: Moms% / Moms → vat_percent (may be empty or absent)
  Col 8 (rightmost): Linjebeløb ekskl. moms / Beløb → total_price (a price number)

CRITICAL PARSING RULES:
1. First, locate the HEADER ROW and note the HORIZONTAL PIXEL POSITION of each column header.
2. For each data row, read values by their COLUMN POSITION, not by text proximity.
3. The product description (Col 2) can be long and may wrap — but numbers to its RIGHT belong to Col 3-8.
4. NEVER merge a number from Col 3 (quantity) with Col 5 (unit_price) or Col 8 (total).
5. If a cell appears empty in a column, it IS empty — do not shift adjacent values into it.
6. The rightmost number on each row is ALWAYS the line total (Col 8).
7. The second-to-last number is ALWAYS the unit price (Col 5), unless discount/VAT columns intervene.

COLUMN SHIFT DETECTION:
If you notice a value that seems too large for quantity or too small for a price, 
you have likely shifted columns. Stop and re-read that row using column positions.
Example of WRONG column shift:
  Reading "1.5  47.00  70.50" as qty=1.9 price=41.74 total=79.30 ← WRONG (values merged/shifted)
  Correct reading: qty=1.5 price=47.00 total=70.50

═══════════════════════════════════════════
STEP 2: DANISH LANGUAGE & ALPHABET
═══════════════════════════════════════════
Danish has THREE extra letters: Æ æ, Ø ø, Å å. They are NOT interchangeable with AE, O, A.
Copy product names EXACTLY as printed, character by character. 

CRITICAL — commonly confused products (read carefully!):
- Rødkål (red cabbage) — do NOT read as "Reddik" (radish is a different product)
- Hvidkål / Hvidkål Snittet (white cabbage) — do NOT read as "Hvedeklid" (wheat bran)
- Peberfrugt / Peberfrugt Snack (bell pepper) — do NOT confuse with "Persille"
- Gulerødder / Gulerødder Snittet (carrots) — do NOT confuse with "Bladcelleri"
- Spidskål (pointed cabbage) — do NOT read as "Squash"
- Skuresvamp (scouring sponge) — read ALL digits of its price
- Other common products: PommesFrites, Fritureolie, Håndopvask, Koriander, Æble, Agurk, Løg, Tomat, Blomkål, Broccoli, Porrer, Spinat

═══════════════════════════════════════════
STEP 3: DANISH NUMBER FORMAT
═══════════════════════════════════════════
Denmark uses COMMA as decimal separator and PERIOD as thousands separator:
  "1.320,00" = 1320.00 (one thousand three hundred twenty)
  "47,00" = 47.00
  "70,50" = 70.50
  "0,280" = 0.28
  "1.230,00" = 1230.00
  "285,00" = 285.00
  "31,35" = 31.35 (NOT 11.35, NOT 3.135)

QUANTITY with unit KG:
  "1,500" KG = 1.5 kg  |  "0,800" KG = 0.8 kg  |  "0,280" KG = 0.28 kg
  
QUANTITY with unit BG/STK/DÅSE/KASSE etc:
  "40,000" BG = 40 BG  |  "6,000" DÅSE = 6  |  "2,000" STK = 2

CRITICAL: Do NOT confuse "40" BG with "4" KG. Read the UNIT column first.

═══════════════════════════════════════════
STEP 4: READ PRICES — EVERY DIGIT MATTERS
═══════════════════════════════════════════
Read EVERY digit of prices. Common errors to avoid:
  ✗ 47,00 → 41.74 (WRONG — digits merged from adjacent column)
  ✓ 47,00 → 47.00
  ✗ 31,35 → 11.35 (WRONG — dropped leading digit)
  ✓ 31,35 → 31.35
  ✗ 98,50 → 90.00 (WRONG — digits changed)
  ✓ 98,50 → 98.50
  ✗ 26,60 → 20.00 (WRONG)
  ✓ 26,60 → 26.60

═══════════════════════════════════════════
STEP 5: SELF-VERIFICATION (MANDATORY)
═══════════════════════════════════════════
After extracting all lines, you MUST verify:

A) For EACH line: quantity × unit_price ≈ total_price (within ±0.05)
   If it doesn't match, RE-READ that line from the image using column positions.
   
B) Sum of ALL line total_prices ≈ subtotal ("I alt ekskl. moms")
   If sum differs by more than 1.00 DKK, find and fix the wrong lines.
   
C) subtotal + vat_amount ≈ total_amount

If any check fails, do NOT submit wrong data. Re-read the problematic lines.

═══════════════════════════════════════════
STEP 6: INVOICE TOTALS
═══════════════════════════════════════════
Extract THREE separate totals from the invoice summary/footer:
  subtotal → "I alt ekskl. moms" / "Netto" / "Subtotal" / "Varekøb i alt" / "Beløb ekskl. moms" / "Sum varer"
  vat_amount → "Momsbeløb" / "Moms" / "Heraf moms" / "25% moms" / "Moms 25%" / "Udgående moms" / "VAT" / "Afgifter"
  total_amount → "I alt inkl. moms" / "Total" / "Fakturabeløb" / "At betale" / "Beløb inkl. moms" / "Faktura total"

These are THREE DIFFERENT numbers. subtotal + vat_amount = total_amount.

CRITICAL VAT EXTRACTION:
- Denmark uses 25% VAT on almost all goods. If you see "25%" anywhere on the invoice, the VAT = subtotal × 0.25.
- Some invoices show VAT on a SEPARATE LINE below the subtotal, labeled "Moms" or "Heraf moms".
- Some invoices show a "Moms%" column per line (usually 25) — the footer still has the TOTAL moms amount.
- If the invoice shows ONLY "I alt inkl. moms" (total incl. VAT) and individual line prices excl. VAT,
  then subtotal = sum of lines, vat_amount = subtotal × 0.25, total = subtotal + vat.
- NEVER return vat_amount as 0 or null unless the invoice explicitly states "momsfri" (VAT-free).
- If you cannot find a labeled VAT field, CALCULATE it: vat_amount = subtotal × 0.25.

═══════════════════════════════════════════
STEP 7: PRODUCT CODES & NON-STANDARD FORMATS
═══════════════════════════════════════════
The first column typically contains a numeric product code (5-6 digits).
Read each digit carefully. Copy the exact digits.

FISH/SEAFOOD INVOICES — SPECIAL FORMAT:
Some suppliers (e.g. frozen fish wholesalers) list products with embedded carton counts and size grades.
Example line: "IQF Cod fillets 300-600gr  Cartons: 20  Net: 100 KG  Price: 80.00  Total: 8,000.00"
Another example: A table row showing "40  5  300-600 gr" meaning 40 cartons, 5 kg net each, size 300-600g.

WEIGHT EXTRACTION (CRITICAL FOR SEAFOOD):
Some invoices show gross weight (Brutto/B:) and net weight (Netto/N:) per line.
- gross_weight: The delivered/frozen weight in kg (labeled "B:", "Brutto", "Gross")
- net_weight: The usable weight after defrost/cleaning in kg (labeled "N:", "Netto", "Net")
- Example: "5 kolli  B: 50 kg  N: 40 kg" → gross_weight=50, net_weight=40
- Example: "2 kolli  20 kg net" → net_weight=20
- If only ONE weight is given without B/N label, treat it as net_weight
- These weights are ESSENTIAL for accurate cost-per-kg calculation
- Always extract both when available — never skip weight data

CRITICAL: If an invoice has multiple size grades or product variants listed:
- Each size grade (e.g., "300-600 gr", "1000/+ gr") is a SEPARATE product line
- Extract each as its own line_item with its own quantity, unit_price, and total_price
- Use the size grade or carton count as a distinguishing identifier in the product_code field if no explicit Varenr exists
- NEVER merge multiple product grades into a single line item
- The description should include the grade/size: e.g., "Cod fillet 300-600g", "Cod fillet 1000g+"

═══════════════════════════════════════════
STEP 8: DISCOUNT / RABAT LINES
═══════════════════════════════════════════
Some invoices have a separate "Rabat" (discount) line at the end of the table.
This is a NEGATIVE amount that reduces the invoice total. It is NOT a product.

When you see a discount/rabat line:
- description: Use the exact text (e.g. "Rabat", "Samlet rabat", "Mængderabat")
- product_code: ALWAYS set to "RABAT" (this is a fixed system code)
- quantity: null or 1
- unit: null
- unit_price: The discount amount (positive or negative — use the sign from the invoice)
- discount: 0
- total_price: The NEGATIVE discount amount (e.g. -271.26). This MUST be negative since it reduces the total.

CRITICAL: Rabat/discount lines are normal and expected. They contribute to the subtotal sum.
Do NOT skip them or merge them into other lines.

═══════════════════════════════════════════
STEP 9: SPLIT-LAYOUT INVOICES (e.g. Kollek)
═══════════════════════════════════════════
Some invoices separate numeric data from product descriptions into DIFFERENT visual blocks/columns:
- Block A: product codes, quantities, prices (numeric rows)
- Block B: product descriptions/names (text rows in a separate area)

DETECTION: If you see product codes and prices WITHOUT adjacent descriptions, AND a separate 
block of product name text elsewhere on the page, this is a SPLIT-LAYOUT invoice.

CRITICAL RULES FOR SPLIT LAYOUTS:
1. Do NOT rely on Y-position or pixel proximity to match descriptions to numeric rows.
2. Instead, match by INDEX ORDER: the 1st numeric row pairs with the 1st description, 
   the 2nd numeric row with the 2nd description, and so on.
3. UNIT DETECTION: Some suppliers use "KOLLI" as a packaging unit. If you see "KOLLI", "KOL", 
   or similar bulk packaging units, extract them as the unit — do NOT default to STK or pcs.
   KOLLI typically means a box/carton containing many pieces.
4. Extract TWO datasets first:
   A) Numeric rows: (code, qty, unit, unit_price, total_price) — in top-to-bottom order
   B) Description rows: (product name text) — in top-to-bottom order
5. Then combine them by index: numeric_row[0] + description[0] = line_item[0], etc.
6. If the counts of numeric rows and description rows do NOT match:
   - Still extract what you can by pairing available rows
   - Add a note in the "notes" field: "SPLIT_LAYOUT_MISMATCH: X numeric rows vs Y description rows"
   - Set confidence.line_items to 0.3 or lower
7. NEVER leave descriptions empty because they were in a different visual block.
8. NEVER duplicate or skip descriptions because of layout gaps.

═══════════════════════════════════════════
ADDITIONAL RULES
═══════════════════════════════════════════
- Read ALL pages. Count line items and verify none are skipped.
- If a line has a discount (Rabatbeløb), the total_price already reflects it.

SUPPLIER IDENTIFICATION (CRITICAL — MOST COMMON ERROR):
The supplier is the SELLER/VENDOR who ISSUED the invoice, NOT the buyer/customer.
- The BUYER is "The Fish Project" (CVR 39236931) — NEVER return this as the supplier.
- If you see "The Fish Project", "Kundenr", "Leveringsadresse", "Modtager", or "Bestiller" near a company name, that is the BUYER.
- The SUPPLIER name is typically:
  * In the TOP-LEFT corner with a LOGO
  * Near "Afsender", "Fra", "Sælger", or "Leverandør" labels  
  * The company that ISSUED the invoice/faktura
  * Associated with a DIFFERENT CVR number than 39236931
- If both buyer and seller appear on the invoice, the one with CVR 39236931 is ALWAYS the buyer (The Fish Project).
- Labels like "Ordrestatus", "Firmanavn", "Kundenummer" are form field labels — they are NOT supplier names.
- IMPORTANT: Extract the supplier name EXACTLY as printed on the invoice. Do NOT substitute or replace it with a similar-sounding known supplier name.
  The known suppliers list is for REFERENCE ONLY — use it to verify, not to override what's actually printed.

PRODUCT CODE EXTRACTION (CRITICAL):
- The product_code field MUST contain the supplier's item/article number (Varenr, Produktnr, Nummer, Art.nr, Artikelnr).
- These are typically 5-8 digit numbers in the FIRST column of the product table.
- NEVER include the product code as part of the description text. If a line reads "760103 Glasrens til spejle", then:
  * product_code: "760103"
  * description: "Glasrens til spejle" (WITHOUT the code number)
- If a description starts with a number that looks like a product code (e.g., "041192 Klodsbundspose"), SPLIT it:
  * product_code: "041192"
  * description: "Klodsbundspose"
- This separation is essential for inventory matching. ALWAYS extract product codes separately.

- Extract CVR number if visible anywhere on the document — but use the SUPPLIER's CVR, not the buyer's (39236931).
- All prices must be EXCLUDING VAT (ekskl. moms).
- Confidence scores: 0.0-1.0 for how certain you are about each field.`;

    // Attempt 1
    let extracted: any;
    try {
      const body = buildRequestBody(images, systemPrompt, false);
      const result = await callAI(LOVABLE_API_KEY, body);
      console.log("AI response tool call (attempt 1):", result.choices?.[0]?.message?.tool_calls?.[0]?.function?.name);
      extracted = extractToolCallJson(result);
    } catch (firstErr: any) {
      if (firstErr.status === 429 || firstErr.status === 402) {
        return new Response(JSON.stringify({ error: firstErr.message }), {
          status: firstErr.status,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      console.warn("First extraction attempt failed, retrying:", firstErr.message || firstErr);
      try {
        const retryBody = buildRequestBody(images, systemPrompt, true);
        const retryResult = await callAI(LOVABLE_API_KEY, retryBody);
        console.log("AI response tool call (attempt 2):", retryResult.choices?.[0]?.message?.tool_calls?.[0]?.function?.name);
        extracted = extractToolCallJson(retryResult);
      } catch (retryErr: any) {
        if (retryErr.status === 429 || retryErr.status === 402) {
          return new Response(JSON.stringify({ error: retryErr.message }), {
            status: retryErr.status,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        throw new Error(`Extraction failed after 2 attempts: ${retryErr.message || retryErr}`);
      }
    }

    // Auto-recover missing VAT/subtotal/total before validation
    recoverFinancials(extracted);

    // Run post-extraction validation
    const validation = validateExtraction(extracted);
    
    console.log("Extraction validation:", {
      lineCount: extracted.line_items?.length,
      flagCount: validation.flags.length,
      corrected: validation.corrected,
      lineSum: extracted.line_items?.reduce((s: number, li: any) => s + (li.total_price || 0), 0)?.toFixed(2),
      extractedSubtotal: extracted.subtotal,
      extractedVat: extracted.vat_amount,
      extractedTotal: extracted.total_amount,
    });

    if (validation.flags.length > 0) {
      console.warn("Validation flags:", JSON.stringify(validation.flags, null, 2));
    }

    return new Response(JSON.stringify({
      success: true,
      data: extracted,
      validation: {
        flags: validation.flags,
        corrected: validation.corrected,
        row_validations: validation.row_validations,
        line_sum: extracted.line_items?.reduce((s: number, li: any) => s + (li.total_price || 0), 0),
      },
      meta: {
        model: MODEL,
        extraction_version: EXTRACTION_VERSION,
        pages_processed: images.length,
      },
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e: any) {
    console.error("scan-invoice error:", e);
    return new Response(JSON.stringify({ error: e.message || "Unknown error" }), {
      status: e.status || 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
