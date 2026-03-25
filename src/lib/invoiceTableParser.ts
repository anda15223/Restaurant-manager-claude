/**
 * Coordinate-based Invoice Table Parser
 * Parses invoice line items using x/y positions from PDF text extraction.
 * 
 * Samhandel/BC Roskilde format uses ANCHOR-BASED parsing:
 *   [product_id] [description...] [qty] [unit] [delivery_date] [unit_price] [discount?] [VAT] [line_total]
 * 
 * Generic format uses column x-ranges.
 */

import type { PageTextData, TextToken } from "./pdfTextExtractor";

// ─── Types ───

export interface ColumnDef {
  name: string;
  xMin: number;
  xMax: number;
}

export interface ParsedRow {
  y: number;
  code: string;
  description: string;
  producer: string;
  quantity: string;
  unit: string;
  unit_price: string;
  discount: string;
  vat_pct: string;
  line_total: string;
  raw_tokens: TextToken[];
}

export interface ParsedInvoice {
  template: string;
  rows: ParsedRow[];
  headerTokens: TextToken[];
  footerTokens: TextToken[];
  line_items: ParsedLineItem[];
  subtotal: number | null;
  vat_amount: number | null;
  total_amount: number | null;
  supplier_name: string | null;
  supplier_cvr: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  currency: string;
}

export interface ParsedLineItem {
  product_code: string | null;
  description: string;
  producer: string | null;
  quantity: number | null;
  unit: string | null;
  raw_unit: string | null;
  normalized_unit: string | null;
  unit_price: number | null;
  total_price: number | null;
  discount: number | null;
  vat_percent: number | null;
  _row_y: number;
}

// ─── Constants ───

const KNOWN_UNITS = new Set([
  // Weight
  "KG", "G",
  // Volume
  "L", "ML", "CL", "LTR", "LITER",
  // Packaging
  "BG", "BO", "SA", "DÅSE", "DASE", "KRT", "KASSE", "STK",
  "BAKKE", "PAKKE", "BDT", "DS", "FL", "PS", "POSE", "PK",
  "BØTTE", "BOTTE", "GL", "SP", "RL", "ARK", "POS",
  // Extended Danish
  "PKG", "FLASKE", "RULLE", "PORTION", "SPAND", "BUNDT",
  "BOKS", "DUNKE", "KS", "TUBE", "PALLE",
  // BC Catering web order units
  "ÆSK", "BT", "BK", "SÆK", "DK",
  // Bulk packaging
  "KOLLI", "KOL",
]);

const UNIT_NORMALIZATION: Record<string, string> = {
  KG: "kg", G: "g", L: "liter", ML: "ml", CL: "cl", LTR: "liter", LITER: "liter",
  BG: "bag", BO: "bottle", SA: "sack", "DÅSE": "can", DASE: "can",
  KRT: "carton", KASSE: "case", STK: "piece", BAKKE: "tray", PAKKE: "pack",
  BDT: "bunch", DS: "can", FL: "bottle", PS: "piece", POSE: "bag", PK: "pack",
  "BØTTE": "tub", BOTTE: "tub", GL: "jar", SP: "bucket", RL: "roll",
  ARK: "sheet", POS: "portion", PKG: "pack", FLASKE: "bottle", RULLE: "roll",
  PORTION: "portion", SPAND: "bucket", BUNDT: "bunch", BOKS: "box",
  DUNKE: "canister", KS: "case", TUBE: "tube", PALLE: "pallet",
  // BC Catering web order units
  "ÆSK": "box", BT: "bunch", BK: "tray", "SÆK": "sack", DK: "canister",
  // Bulk packaging
  KOLLI: "kolli", KOL: "kolli",
};

function normalizeUnit(raw: string | null): string | null {
  if (!raw) return null;
  return UNIT_NORMALIZATION[raw.toUpperCase()] || raw.toLowerCase();
}

const DATE_REGEX = /^\d{2}-\d{2}-\d{4}$/;


// ─── Locale-aware number parsing ───

function parseDanishNumber(text: string): number | null {
  if (!text || !text.trim()) return null;
  let s = text.trim().replace(/\s/g, "");

  // Remove currency symbols
  s = s.replace(/[¤$\u20AC£¥]/g, "").replace(/\s*(kr\.?|dkk)\s*$/i, "").trim();
  if (!s) return null;

  // Auto-detect format based on position of last comma vs last dot
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");

  if (lastComma > lastDot) {
    // Comma is decimal separator (Danish): "1.940,31" or "47,00"
    s = s.replace(/\./g, ""); // Remove thousand separators (dots)
    s = s.replace(",", ".");  // Convert decimal separator
  } else if (lastDot > lastComma) {
    // Dot is decimal separator: "1,940.31" (English) — rare in DK but handle it
    s = s.replace(/,/g, ""); // Remove thousand separators (commas)
  } else {
    // No comma or dot, or neither — just parse as-is
  }

  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// ─── Row segmentation by Y coordinate ───

function segmentRows(tokens: TextToken[], yTolerance = 3): TextToken[][] {
  if (tokens.length === 0) return [];

  const sorted = [...tokens].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: TextToken[][] = [];
  let currentRow: TextToken[] = [sorted[0]];
  let currentY = sorted[0].y;

  for (let i = 1; i < sorted.length; i++) {
    if (Math.abs(sorted[i].y - currentY) <= yTolerance) {
      currentRow.push(sorted[i]);
    } else {
      rows.push(currentRow);
      currentRow = [sorted[i]];
      currentY = sorted[i].y;
    }
  }
  rows.push(currentRow);
  return rows;
}

// ─── Layout types ───

export type LayoutType = "standard" | "multiline" | "split";

/**
 * Detect if the invoice uses a split layout where numeric data (codes, qty, prices)
 * and product descriptions are in separate visual blocks.
 * 
 * Returns "split" if codes exist without nearby descriptions,
 * "multiline" if codes have descriptions nearby (anchor-based),
 * "standard" otherwise.
 */
function detectLayoutType(
  dataRows: TextToken[][],
  pageWidth: number
): LayoutType {
  // Count rows with product codes (4+ digit first token)
  let codeRows = 0;
  let codeRowsWithDescription = 0;
  let pureDescriptionRows = 0;

  for (const row of dataRows) {
    const sorted = [...row].sort((a, b) => a.x - b.x);
    if (sorted.length === 0) continue;

    const firstToken = sorted[0]?.text.trim() || "";
    const hasCode = /^\d{4,}$/.test(firstToken);
    const hasPrice = sorted.some(t => /^-?[\d.,]+$/.test(t.text.trim()) && parseDanishNumber(t.text.trim()) !== null && parseDanishNumber(t.text.trim())! > 1);
    const hasLetters = sorted.some(t => /[A-Za-zÆØÅæøå]{3,}/.test(t.text));

    if (hasCode && hasPrice) {
      codeRows++;
      // Check if there's a text description near the code (within 50% of page width)
      const descTokens = sorted.filter(t => /[A-Za-zÆØÅæøå]{3,}/.test(t.text) && t.x / pageWidth < 0.55);
      // Exclude unit-only tokens
      const realDescTokens = descTokens.filter(t => !KNOWN_UNITS.has(t.text.trim().toUpperCase()));
      if (realDescTokens.length > 0) {
        codeRowsWithDescription++;
      }
    } else if (hasLetters && !hasPrice && !hasCode) {
      // Pure text row — could be part of a description block
      const rowText = sorted.map(t => t.text).join(" ");
      if (rowText.length > 15 && !isHeaderRow(sorted)) {
        pureDescriptionRows++;
      }
    }
  }

  console.log(`[LayoutDetect] codeRows=${codeRows}, withDesc=${codeRowsWithDescription}, pureDescRows=${pureDescriptionRows}`);

  if (codeRows === 0) return "standard";

  // If most code rows lack nearby descriptions but we have a separate description block
  const descRatio = codeRowsWithDescription / codeRows;
  if (codeRows >= 2 && descRatio < 0.3 && pureDescriptionRows >= codeRows * 0.5) {
    console.log("[LayoutDetect] → SPLIT layout detected");
    return "split";
  }

  // If codes have descriptions nearby → multiline (anchor-based)
  if (codeRows >= 2 && descRatio >= 0.5) {
    return "multiline";
  }

  return "standard";
}

/**
 * Parse a split-layout invoice where numeric rows and description rows
 * are in separate visual blocks. Match them by index order.
 */
function parseSplitLayout(
  dataRows: TextToken[][],
  pageWidth: number
): { rows: ParsedRow[]; layoutNote: string | null } {
  const numericRows: { code: string; qty: string; unit: string; unitPrice: string; lineTotal: string; y: number; raw: TextToken[] }[] = [];
  const descriptionRows: { text: string; y: number }[] = [];

  for (const row of dataRows) {
    const sorted = mergeDanishDecimalTokens(row);
    if (sorted.length === 0 || isHeaderRow(sorted)) continue;

    const firstToken = sorted[0]?.text.trim() || "";
    const hasCode = /^\d{4,}$/.test(firstToken);
    const numericTokens = sorted.filter(t => /^-?[\d.,]+$/.test(t.text.trim()) && parseDanishNumber(t.text.trim()) !== null);
    const hasPrice = numericTokens.length >= 2;

    if (hasCode && hasPrice) {
      // This is a numeric row — parse right-to-left
      const toks = sorted.map(t => t.text.trim()).filter(Boolean);
      const code = toks[0];

      // Collect numbers from the right
      const rightNums: string[] = [];
      for (let i = toks.length - 1; i >= 1; i--) {
        if (/^-?[\d.,]+$/.test(toks[i]) && parseDanishNumber(toks[i]) !== null) {
          rightNums.unshift(toks[i]);
        } else break;
      }

      let qty = "";
      let unit = "";
      let unitPrice = "";
      let lineTotal = "";

      // Find unit token between code and numbers
      const numStartIdx = toks.length - rightNums.length;
      for (let i = 1; i < numStartIdx; i++) {
        if (KNOWN_UNITS.has(toks[i].toUpperCase())) {
          unit = toks[i];
          // qty is just before unit
          if (i > 1 && /^[\d.,]+$/.test(toks[i - 1])) {
            qty = toks[i - 1];
          }
          break;
        }
      }

      // If no unit found in middle, try to extract from right nums
      if (!unit && rightNums.length >= 2) {
        // Check if any of the middle tokens between code and numbers is a qty
        for (let i = 1; i < numStartIdx; i++) {
          if (/^[\d.,]+$/.test(toks[i])) {
            qty = toks[i];
            break;
          }
        }
      }

      if (rightNums.length >= 2) {
        unitPrice = rightNums[rightNums.length - 2];
        lineTotal = rightNums[rightNums.length - 1];
      } else if (rightNums.length === 1) {
        lineTotal = rightNums[0];
      }

      // If qty still empty, try first right number if we have 3+
      if (!qty && rightNums.length >= 3) {
        qty = rightNums[0];
        unitPrice = rightNums[rightNums.length - 2];
        lineTotal = rightNums[rightNums.length - 1];
      }

      numericRows.push({
        code,
        qty,
        unit,
        unitPrice,
        lineTotal,
        y: sorted[0]?.y || 0,
        raw: row,
      });
    } else {
      // Check if this is a description row (has letters, no prices)
      const rowText = sorted.map(t => t.text).join(" ").trim();
      if (/[A-Za-zÆØÅæøå]{3,}/.test(rowText) && rowText.length > 5) {
        // Skip footer-like rows
        const lower = rowText.toLowerCase();
        if (!FOOTER_KEYWORDS.some(kw => lower.includes(kw))) {
          descriptionRows.push({ text: rowText, y: sorted[0]?.y || 0 });
        }
      }
    }
  }

  console.log(`[SplitLayout] Found ${numericRows.length} numeric rows and ${descriptionRows.length} description rows`);

  // Match by index order
  const parsedRows: ParsedRow[] = [];
  let layoutNote: string | null = null;

  if (numericRows.length > 0 && descriptionRows.length > 0 && numericRows.length !== descriptionRows.length) {
    layoutNote = `SPLIT_LAYOUT_MISMATCH: ${numericRows.length} numeric rows vs ${descriptionRows.length} description rows`;
    console.warn(`[SplitLayout] ${layoutNote}`);
  }

  for (let i = 0; i < numericRows.length; i++) {
    const nr = numericRows[i];
    const desc = descriptionRows[i]?.text || "UNKNOWN";

    parsedRows.push({
      y: nr.y,
      code: nr.code,
      description: desc,
      producer: "",
      quantity: nr.qty,
      unit: nr.unit,
      unit_price: nr.unitPrice,
      discount: "",
      vat_pct: "",
      line_total: nr.lineTotal,
      raw_tokens: nr.raw,
    });
  }

  return { rows: parsedRows, layoutNote };
}

// ─── Template detection ───

interface SupplierTemplate {
  name: string;
  identifiers: string[];
  columns: {
    code: [number, number];
    description: [number, number];
    quantity: [number, number];
    unit: [number, number];
    unit_price: [number, number];
    discount: [number, number];
    vat_pct: [number, number];
    line_total: [number, number];
  };
}

const TEMPLATES: SupplierTemplate[] = [
  {
    name: "samhandel",
    identifiers: ["samhandel", "grønt engros", "grøntengros", "bc roskilde"],
    columns: {
      code: [0.0, 0.10],
      description: [0.10, 0.48],
      quantity: [0.48, 0.56],
      unit: [0.56, 0.62],
      unit_price: [0.62, 0.72],
      discount: [0.72, 0.80],
      vat_pct: [0.80, 0.86],
      line_total: [0.86, 1.0],
    },
  },
  {
    name: "bc_weborder",
    identifiers: ["ordrenr", "print bestilling", "bestilling", "bc catering"],
    columns: {
      // BC web order: Varenr | Beskrivelse | Mærke | Antal | Enhed | Enhedspris | Liniepris
      code: [0.0, 0.10],
      description: [0.10, 0.38],
      quantity: [0.50, 0.58],
      unit: [0.58, 0.65],
      unit_price: [0.65, 0.80],
      discount: [0.95, 1.0], // not used, placeholder
      vat_pct: [0.95, 1.0],  // not used, placeholder
      line_total: [0.80, 1.0],
    },
  },
  {
    name: "generic",
    identifiers: [],
    columns: {
      code: [0.0, 0.10],
      description: [0.10, 0.45],
      quantity: [0.45, 0.54],
      unit: [0.54, 0.60],
      unit_price: [0.60, 0.72],
      discount: [0.72, 0.80],
      vat_pct: [0.80, 0.87],
      line_total: [0.87, 1.0],
    },
  },
];

function detectTemplate(allTokens: TextToken[]): SupplierTemplate {
  const fullText = allTokens.map((t) => t.text).join(" ").toLowerCase();
  for (const tmpl of TEMPLATES) {
    if (tmpl.identifiers.length === 0) continue;
    if (tmpl.identifiers.some((id) => fullText.includes(id))) {
      return tmpl;
    }
  }
  return TEMPLATES[TEMPLATES.length - 1];
}

// ─── Identify table zone ───

const TABLE_HEADER_KEYWORDS = [
  "antal", "enhed", "pris", "beløb", "varenr", "nummer",
  "beskrivelse", "moms", "rabat", "enhedspris", "linjebeløb",
  "produktnavn", "varetekst", "mængde", "liniepris", "mærke",
];

const FOOTER_KEYWORDS = [
  "i alt", "subtotal", "netto", "total", "betale",
  "varekøb", "fakturabeløb", "momsbeløb",
];

function isHeaderRow(row: TextToken[]): boolean {
  const rowText = row.map((t) => t.text.toLowerCase()).join(" ");
  const matches = TABLE_HEADER_KEYWORDS.filter((kw) => rowText.includes(kw));
  return matches.length >= 2;
}

function findTableZones(
  rows: TextToken[][],
): { headerRowIdx: number; firstDataRowIdx: number; lastDataRowIdx: number }[] {
  const zones: { headerRowIdx: number; firstDataRowIdx: number; lastDataRowIdx: number }[] = [];

  let i = 0;
  while (i < rows.length) {
    // Find next header row
    let headerRowIdx = -1;
    for (let j = i; j < rows.length; j++) {
      if (isHeaderRow(rows[j])) {
        headerRowIdx = j;
        break;
      }
    }
    if (headerRowIdx === -1) break;

    // Find last data row (before footer or next header)
    let lastDataRowIdx = rows.length - 1;
    for (let j = headerRowIdx + 1; j < rows.length; j++) {
      const rowText = rows[j].map((t) => t.text.toLowerCase()).join(" ");
      if (FOOTER_KEYWORDS.some((kw) => rowText.includes(kw))) {
        lastDataRowIdx = j - 1;
        break;
      }
    }

    if (headerRowIdx + 1 <= lastDataRowIdx) {
      zones.push({
        headerRowIdx,
        firstDataRowIdx: headerRowIdx + 1,
        lastDataRowIdx,
      });
    }

    i = lastDataRowIdx + 1;
  }

  return zones;
}

// ─── Anchor-based Samhandel row parser ───

function parseSamhandelRow(tokens: TextToken[], rowIndex: number): ParsedRow | null {
  const sorted = mergeDanishDecimalTokens(tokens);

  // Skip header-like rows on subsequent pages
  if (isHeaderRow(sorted)) return null;

  // Find anchors: unit token and delivery date
  let unitIdx = -1;
  let dateIdx = -1;

  for (let i = 0; i < sorted.length; i++) {
    const text = sorted[i].text.trim();
    const upper = text.toUpperCase();
    if (unitIdx === -1 && KNOWN_UNITS.has(upper)) {
      unitIdx = i;
    }
    if (dateIdx === -1 && DATE_REGEX.test(text)) {
      dateIdx = i;
    }
  }

  // If no unit found, this isn't a valid product row
  if (unitIdx === -1) {
    // Fallback: check if it's a continuation/description-only row
    // Try to find at least 2 numeric tokens at the end
    const numericAtEnd: string[] = [];
    for (let i = sorted.length - 1; i >= 0; i--) {
      const t = sorted[i].text.trim();
      if (/^-?[\d.,]+$/.test(t) && parseDanishNumber(t) !== null) {
        numericAtEnd.unshift(t);
      } else {
        break;
      }
    }
    if (numericAtEnd.length < 2) return null;

    // Assume: description tokens + numeric tail
    const descEnd = sorted.length - numericAtEnd.length;
    let code = "";
    const descParts: string[] = [];
    for (let i = 0; i < descEnd; i++) {
      const t = sorted[i].text.trim();
      if (i === 0 && /^\d{4,}$/.test(t)) {
        code = t;
      } else {
        descParts.push(t);
      }
    }

    // Try to assign: last = total, second-to-last = vat, etc.
    let unit_price = "";
    let discount = "";
    let vat_pct = "";
    let line_total = numericAtEnd[numericAtEnd.length - 1];

    if (numericAtEnd.length >= 3) {
      vat_pct = numericAtEnd[numericAtEnd.length - 2];
      unit_price = numericAtEnd[0];
      if (numericAtEnd.length === 4) {
        discount = numericAtEnd[1];
      }
    } else if (numericAtEnd.length === 2) {
      vat_pct = numericAtEnd[0];
    }

    const desc = descParts.join(" ").trim();
    if (!desc && !code) return null;

    return {
      y: sorted[0]?.y || 0,
      code,
      description: desc,
      producer: "",
      quantity: "",
      unit: "",
      unit_price,
      discount,
      vat_pct,
      line_total,
      raw_tokens: tokens,
    };
  }

  // Quantity = token just before unit
  const qtyIdx = unitIdx - 1;
  if (qtyIdx < 0) return null;

  const quantity = sorted[qtyIdx].text.trim();
  const unit = sorted[unitIdx].text.trim();

  // Product code and description = tokens before quantity
  let code = "";
  const descParts: string[] = [];
  for (let i = 0; i < qtyIdx; i++) {
    const t = sorted[i].text.trim();
    if (i === 0 && /^\d{4,}$/.test(t)) {
      code = t;
    } else {
      descParts.push(t);
    }
  }
  const description = descParts.join(" ");

  // Collect numeric tokens after the date (or after unit if no date)
  const numericStartIdx = dateIdx !== -1 ? dateIdx + 1 : unitIdx + 1;
  const numericTokens: string[] = [];
  for (let i = numericStartIdx; i < sorted.length; i++) {
    const t = sorted[i].text.trim();
    // Skip dates we might have missed
    if (DATE_REGEX.test(t)) continue;
    // Accept numeric-looking tokens (commas, periods, minus signs)
    if (/^-?[\d.,]+$/.test(t) && parseDanishNumber(t) !== null) {
      numericTokens.push(t);
    }
  }

  let unit_price = "";
  let discount = "";
  let vat_pct = "";
  let line_total = "";

  if (numericTokens.length === 3) {
    // [price, VAT, total] — no discount
    [unit_price, vat_pct, line_total] = numericTokens;
  } else if (numericTokens.length === 4) {
    // [price, discount, VAT, total]
    [unit_price, discount, vat_pct, line_total] = numericTokens;
  } else if (numericTokens.length >= 2) {
    // Fallback: last = total, work backwards
    line_total = numericTokens[numericTokens.length - 1];
    vat_pct = numericTokens[numericTokens.length - 2];
    if (numericTokens.length >= 3) {
      unit_price = numericTokens[0];
    }
    if (numericTokens.length >= 5) {
      discount = numericTokens[1];
    }
  } else if (numericTokens.length === 1) {
    line_total = numericTokens[0];
  }

  if (!description && !code) return null;

  const debug = rowIndex < 5;
  if (debug) {
    console.log(`[Samhandel] Row ${rowIndex}: code="${code}" desc="${description}" qty="${quantity}" unit="${unit}" price="${unit_price}" disc="${discount}" vat="${vat_pct}" total="${line_total}" (${numericTokens.length} numeric tokens after date)`);
  }

  return {
    y: sorted[0]?.y || 0,
    code,
    description,
    producer: "",
    quantity,
    unit,
    unit_price,
    discount,
    vat_pct,
    line_total,
    raw_tokens: tokens,
  };
}

// ─── Merge split Danish decimal tokens ───
// PDF.js often splits "19,47" into ["19", ",47"] or ["19,", "47"] or ["19", ",", "47"]
// This merges them back into single tokens before parsing.

function mergeDanishDecimalTokens(tokens: TextToken[]): TextToken[] {
  const sorted = [...tokens].sort((a, b) => a.x - b.x);
  const merged: TextToken[] = [];
  let i = 0;

  // Use wider gap tolerance — web-generated PDFs (BC web orders) have wider token spacing
  const GAP = 20;

  while (i < sorted.length) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    const next2 = sorted[i + 2];

    // Pattern: "19" + "," + "47" → "19,47" (3 tokens, comma is separate)
    if (next && next2 && curr.text.match(/^\d+$/) && next.text === "," && next2.text.match(/^\d+$/)) {
      const gap1 = next.x - (curr.x + curr.width);
      const gap2 = next2.x - (next.x + next.width);
      if (gap1 < GAP && gap2 < GAP) {
        merged.push({
          ...curr,
          text: curr.text + "," + next2.text,
          width: (next2.x + next2.width) - curr.x,
        });
        i += 3;
        continue;
      }
    }

    // Pattern: "19," + "47" → "19,47" (trailing comma)
    if (next && curr.text.match(/^\d+,$/) && next.text.match(/^\d+$/)) {
      const gap = next.x - (curr.x + curr.width);
      if (gap < GAP) {
        merged.push({
          ...curr,
          text: curr.text + next.text,
          width: (next.x + next.width) - curr.x,
        });
        i += 2;
        continue;
      }
    }

    // Pattern: "19" + ",47" → "19,47" (leading comma on next)
    if (next && curr.text.match(/^\d+$/) && next.text.match(/^,\d+$/)) {
      const gap = next.x - (curr.x + curr.width);
      if (gap < GAP) {
        merged.push({
          ...curr,
          text: curr.text + next.text,
          width: (next.x + next.width) - curr.x,
        });
        i += 2;
        continue;
      }
    }

    // Pattern: "1.320" + "," + "00" → "1.320,00" (thousands with decimal)
    if (next && next2 && curr.text.match(/^[\d.]+$/) && next.text === "," && next2.text.match(/^\d+$/)) {
      const gap1 = next.x - (curr.x + curr.width);
      const gap2 = next2.x - (next.x + next.width);
      if (gap1 < GAP && gap2 < GAP) {
        merged.push({
          ...curr,
          text: curr.text + "," + next2.text,
          width: (next2.x + next2.width) - curr.x,
        });
        i += 3;
        continue;
      }
    }

    // Pattern: text ending with digit(s) + ".NNN" or ",NN" numeric token
    // e.g. "Catersource1" + ".083,00" → strip "1" from text, create "1.083,00"
    if (next && /\d$/.test(curr.text) && /^[.,]\d{2,3}/.test(next.text)) {
      const gap = next.x - (curr.x + curr.width);
      if (gap < GAP) {
        const match = curr.text.match(/^(.*?)(\d+)$/);
        if (match && match[1].length > 0) {
          const textPart = match[1];
          const digitPart = match[2];
          merged.push({
            ...curr,
            text: textPart,
            width: curr.width * (textPart.length / curr.text.length),
          });
          merged.push({
            ...next,
            text: digitPart + next.text,
            x: curr.x + curr.width * (textPart.length / curr.text.length),
            width: (next.x + next.width) - (curr.x + curr.width * (textPart.length / curr.text.length)),
          });
          i += 2;
          continue;
        }
      }
    }

    // Pattern: "1" + ".083,00" → "1.083,00" (pure numeric + dot-thousands)
    if (next && curr.text.match(/^\d{1,2}$/) && next.text.match(/^\.\d{3}/)) {
      const gap = next.x - (curr.x + curr.width);
      if (gap < GAP) {
        merged.push({
          ...curr,
          text: curr.text + next.text,
          width: (next.x + next.width) - curr.x,
        });
        i += 2;
        continue;
      }
    }

    // Pattern: "1." + "083,00" → "1.083,00" (trailing dot + 3-digit number)
    if (next && curr.text.match(/^\d+\.$/) && next.text.match(/^\d{3}/)) {
      const gap = next.x - (curr.x + curr.width);
      if (gap < GAP) {
        merged.push({
          ...curr,
          text: curr.text + next.text,
          width: (next.x + next.width) - curr.x,
        });
        i += 2;
        continue;
      }
    }

    // Pattern: "1" + "." + "083" [+ "," + "00"] → "1.083,00" (split thousands marker with optional split decimal)
    if (next && next2 && curr.text.match(/^\d{1,2}$/) && next.text === "." && next2.text.match(/^\d{3}(?:,\d{2})?$/)) {
      const gap1 = next.x - (curr.x + curr.width);
      const gap2 = next2.x - (next.x + next.width);
      if (gap1 < GAP && gap2 < GAP) {
        // Check if there are also trailing comma + decimals as separate tokens (5-token pattern)
        const next3 = sorted[i + 3];
        const next4 = sorted[i + 4];
        if (next3 && next4 && next2.text.match(/^\d{3}$/) && next3.text === "," && next4.text.match(/^\d{2}$/)) {
          const gap3 = next3.x - (next2.x + next2.width);
          const gap4 = next4.x - (next3.x + next3.width);
          if (gap3 < GAP && gap4 < GAP) {
            merged.push({
              ...curr,
              text: `${curr.text}.${next2.text},${next4.text}`,
              width: (next4.x + next4.width) - curr.x,
            });
            i += 5;
            continue;
          }
        }
        // 3-token pattern (next2 already includes decimal like "083,00")
        merged.push({
          ...curr,
          text: `${curr.text}.${next2.text}`,
          width: (next2.x + next2.width) - curr.x,
        });
        i += 3;
        continue;
      }
    }

    // Pattern: "1940" + "." + "31" → in Danish context, treat as "1940,31" (dot as decimal from PDF)
    if (next && next2 && curr.text.match(/^\d+$/) && next.text === "." && next2.text.match(/^\d{2}$/)) {
      const gap1 = next.x - (curr.x + curr.width);
      const gap2 = next2.x - (next.x + next.width);
      if (gap1 < GAP && gap2 < GAP) {
        merged.push({
          ...curr,
          text: curr.text + "," + next2.text,
          width: (next2.x + next2.width) - curr.x,
        });
        i += 3;
        continue;
      }
    }

    merged.push(curr);
    i++;
  }

  return merged;
}

// ─── Known producers for BC Catering web orders ───
const KNOWN_PRODUCERS = new Set([
  "INSULA", "ARLA", "ARLA PRO", "CATERSOURCE", "SCHULSTAD",
  "LURPAK", "COCIO", "HARBOE", "DANISH CROWN", "TULIP",
  "ARDO", "FRILAND", "GESTUS", "NATURLI", "THISE",
  "GRAMBOGÅRD", "GRAM", "ROSE POULTRY", "HK SCAN",
  "LANTMÄNNEN", "WASA", "BEAUVAIS", "RISENTA",
  "KNORR", "KIKKOMAN", "HEINZ", "HELLMANNS", "HELLMANN'S",
  "TABASCO", "LEA & PERRINS", "HP", "MAGGI",
]);

// ─── BC Catering Web Order parser ───
// Structure-based: uses product code as anchor, parses RIGHT-TO-LEFT.
// Format: [code] [description...] [brand] [qty] [unit] [unit_price] [line_total]

function parseBCWeborderRow(tokens: TextToken[], rowIndex: number, pageWidth: number): ParsedRow | null {
  // First merge split Danish decimals
  const sorted = mergeDanishDecimalTokens(tokens);

  if (rowIndex < 10) {
    const mergedTexts = sorted.map(t => `"${t.text}"@${Math.round(t.x)}(xf=${(t.x/pageWidth).toFixed(2)})`);
    console.log(`[BCWeborder] Row ${rowIndex} MERGED tokens:`, mergedTexts.join(" | "));
  }

  if (isHeaderRow(sorted)) return null;

  // ─── RIGHT-TO-LEFT parsing ───
  // Work with text tokens from right to left to extract: price, unit_price, unit, qty
  // Then what remains is: [code] [description...] [producer]

  const toks = sorted.map(t => t.text.trim()).filter(Boolean);
  if (toks.length < 3) return null;

  // Extract product code from the first token
  let code = "";
  let startIdx = 0;
  if (/^\d{4,}$/.test(toks[0])) {
    code = toks[0];
    startIdx = 1;
  }

  // Parse from RIGHT: find numeric tokens at the end (prices)
  // Walk backwards collecting numbers
  const rightNums: { idx: number; value: string }[] = [];
  for (let i = toks.length - 1; i >= startIdx; i--) {
    const t = toks[i];
    if (/^-?[\d.,]+$/.test(t) && parseDanishNumber(t) !== null) {
      rightNums.unshift({ idx: i, value: t });
    } else {
      break; // stop at first non-numeric from the right
    }
  }

  if (rightNums.length === 0) return null; // no prices = not a product row

  let unit_price = "";
  let line_total = "";

  if (rightNums.length >= 2) {
    unit_price = rightNums[0].value;
    line_total = rightNums[rightNums.length - 1].value;
  } else if (rightNums.length === 1) {
    line_total = rightNums[0].value;
  }

  const afterPricesIdx = rightNums[0].idx; // everything before this is desc/unit/qty

  // Now find unit and qty just before the prices
  // Walk backwards from afterPricesIdx to find unit, then qty
  let unit = "";
  let quantity = "";
  let descEndIdx = afterPricesIdx; // where description+producer ends

  // Look for unit token
  for (let i = afterPricesIdx - 1; i >= startIdx; i--) {
    const upper = toks[i].toUpperCase();
    if (KNOWN_UNITS.has(upper)) {
      unit = toks[i];
      // qty should be just before unit
      if (i - 1 >= startIdx && /^\d+$/.test(toks[i - 1])) {
        quantity = toks[i - 1];
        descEndIdx = i - 1;
      } else {
        quantity = "1"; // infer qty=1
        descEndIdx = i;
      }
      break;
    }
  }

  if (!unit) {
    // No unit found — try to infer: token before prices might be qty
    if (afterPricesIdx - 1 >= startIdx && /^\d+$/.test(toks[afterPricesIdx - 1])) {
      quantity = toks[afterPricesIdx - 1];
      descEndIdx = afterPricesIdx - 1;
    } else {
      quantity = "1";
      descEndIdx = afterPricesIdx;
    }
  }

  // Everything from startIdx to descEndIdx is description + producer
  const middleTokens = toks.slice(startIdx, descEndIdx);

  if (middleTokens.length === 0 && !code) return null;

  // ─── Split product name vs producer ───
  // Try matching known producers from the end of middleTokens
  let description = "";
  let producer = "";

  if (middleTokens.length > 0) {
    let matched = false;
    // Try multi-word producers first (up to 3 words from end)
    for (let len = Math.min(3, middleTokens.length - 1); len >= 1; len--) {
      const candidate = middleTokens.slice(middleTokens.length - len).join(" ");
      if (KNOWN_PRODUCERS.has(candidate.toUpperCase())) {
        description = middleTokens.slice(0, middleTokens.length - len).join(" ");
        producer = candidate;
        matched = true;
        break;
      }
    }

    if (!matched) {
      // Heuristic: if last token is a single capitalized word (not a number/unit),
      // and there are at least 2 tokens, treat it as producer
      const lastToken = middleTokens[middleTokens.length - 1];
      const isCapitalized = /^[A-ZÆØÅ][a-zæøå]*$/.test(lastToken) || /^[A-ZÆØÅ]{2,}$/.test(lastToken);
      const isNotNumber = !/^\d/.test(lastToken);
      const isNotUnit = !KNOWN_UNITS.has(lastToken.toUpperCase());

      if (middleTokens.length >= 2 && isCapitalized && isNotNumber && isNotUnit && lastToken.length >= 3) {
        description = middleTokens.slice(0, -1).join(" ");
        producer = lastToken;
      } else {
        description = middleTokens.join(" ");
      }
    }
  }

  // ─── Qty/price merge fix ───
  // When qty was inferred as "1" but the unit_price looks like it has qty merged in
  const parsedQty = parseDanishNumber(quantity);
  let parsedUnitPrice = parseDanishNumber(unit_price);
  let parsedLineTotal = parseDanishNumber(line_total);

  if (parsedQty && parsedUnitPrice && parsedLineTotal && quantity === "1") {
    // Not inferred — skip merge fix
  }

  if (!description && !code) return null;

  console.log(`[BCWeborder] Row ${rowIndex}: code="${code}" desc="${description}" producer="${producer}" qty="${quantity}" unit="${unit}" price="${unit_price}" total="${line_total}"`);

  return {
    y: sorted[0]?.y || 0,
    code,
    description,
    producer,
    quantity,
    unit,
    unit_price,
    discount: "",
    vat_pct: "",
    line_total,
    raw_tokens: tokens,
  };
}

function parseBCContinuationText(tokens: TextToken[]): string | null {
  const sorted = [...tokens].sort((a, b) => a.x - b.x);
  if (sorted.length === 0 || isHeaderRow(sorted)) return null;

  const rowText = sorted.map((t) => t.text.trim()).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  if (!rowText) return null;
  if (!/[A-Za-zÆØÅæøå]/.test(rowText)) return null;

  const lower = rowText.toLowerCase();
  if (FOOTER_KEYWORDS.some((kw) => lower.includes(kw))) return null;

  // Continuation rows should not start with a new product code
  if (/^\d{4,}\b/.test(sorted[0].text.trim())) return null;

  // Accept text-only continuation rows (brand names like "Insula", sub-descriptions like "glasflaske")
  // as well as rows with digits/units (e.g. "østers 24 stk", "Banan i PS")

  // Exclude rows that already look like a full priced product row
  const numericTokensAfterUnit: string[] = [];
  let unitIdx = -1;
  for (let i = 0; i < sorted.length; i++) {
    if (KNOWN_UNITS.has(sorted[i].text.trim().toUpperCase())) {
      unitIdx = i;
      break;
    }
  }
  if (unitIdx !== -1) {
    for (let i = unitIdx + 1; i < sorted.length; i++) {
      const t = sorted[i].text.trim();
      if (/^-?[\d.,]+$/.test(t) && parseDanishNumber(t) !== null) {
        numericTokensAfterUnit.push(t);
      }
    }
  }
  if (numericTokensAfterUnit.length >= 2) return null;

  return rowText;
}

// ─── Generic column-based parser ───

function assignToColumn(
  token: TextToken,
  columns: SupplierTemplate["columns"],
  pageWidth: number
): string | null {
  const xFrac = token.x / pageWidth;
  const colEntries = Object.entries(columns) as [string, [number, number]][];

  let bestCol: string | null = null;
  let bestOverlap = -1;

  for (const [name, [xMin, xMax]] of colEntries) {
    if (xFrac >= xMin - 0.01 && xFrac < xMax + 0.01) {
      const overlap = Math.min(xMax, xFrac + 0.05) - Math.max(xMin, xFrac);
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestCol = name;
      }
    }
  }

  return bestCol;
}

function detectColumnsFromHeader(
  headerRow: TextToken[],
  pageWidth: number
): SupplierTemplate["columns"] | null {
  const headerMap: Record<string, number> = {};
  const headerKeywords: Record<string, string[]> = {
    code: ["nummer", "varenr", "produktnr", "kode", "nr"],
    description: ["beskrivelse", "varetekst", "produktnavn", "betegnelse", "vare"],
    quantity: ["antal", "mængde", "ant", "kolli"],
    unit: ["enhed", "enh"],
    unit_price: ["enhedspris", "pris", "à", "stk.pris"],
    discount: ["rabat"],
    vat_pct: ["moms", "moms%"],
    line_total: ["beløb", "linjebeløb", "ialt", "i alt", "total", "netto"],
  };

  for (const token of headerRow) {
    const lower = token.text.toLowerCase();
    for (const [field, keywords] of Object.entries(headerKeywords)) {
      if (keywords.some((kw) => lower.includes(kw))) {
        if (!headerMap[field]) {
          headerMap[field] = token.x;
        }
      }
    }
  }

  if (!headerMap.quantity && !headerMap.unit_price && !headerMap.line_total) {
    return null;
  }

  const sortedFields = Object.entries(headerMap).sort((a, b) => a[1] - b[1]);
  const columns: any = {};

  for (let i = 0; i < sortedFields.length; i++) {
    const [field, x] = sortedFields[i];
    const nextX = i < sortedFields.length - 1 ? sortedFields[i + 1][1] : pageWidth;
    columns[field] = [x / pageWidth - 0.02, nextX / pageWidth];
  }

  const defaults: SupplierTemplate["columns"] = {
    code: [0.0, 0.10],
    description: [0.10, 0.45],
    quantity: [0.45, 0.54],
    unit: [0.54, 0.60],
    unit_price: [0.60, 0.72],
    discount: [0.72, 0.80],
    vat_pct: [0.80, 0.87],
    line_total: [0.87, 1.0],
  };

  for (const key of Object.keys(defaults) as Array<keyof typeof defaults>) {
    if (!columns[key]) {
      columns[key] = defaults[key];
    }
  }

  return columns;
}

function parseGenericRow(
  row: TextToken[],
  columns: SupplierTemplate["columns"],
  pageWidth: number
): ParsedRow | null {
  const colValues: Record<string, string[]> = {
    code: [], description: [], quantity: [], unit: [],
    unit_price: [], discount: [], vat_pct: [], line_total: [],
  };

  for (const token of row) {
    const col = assignToColumn(token, columns, pageWidth);
    if (col && colValues[col]) {
      colValues[col].push(token.text);
    }
  }

  const desc = colValues.description.join(" ").trim();
  if (!desc && colValues.code.join("").trim() === "") return null;

  return {
    y: row[0]?.y || 0,
    code: colValues.code.join(" ").trim(),
    description: desc,
    producer: "",
    quantity: colValues.quantity.join("").trim(),
    unit: colValues.unit.join("").trim(),
    unit_price: colValues.unit_price.join("").trim(),
    discount: colValues.discount.join("").trim(),
    vat_pct: colValues.vat_pct.join("").trim(),
    line_total: colValues.line_total.join("").trim(),
    raw_tokens: row,
  };
}

// ─── Extract footer totals ───

function extractFooterTotals(
  rows: TextToken[][],
  lastDataRowIdx: number
): { subtotal: number | null; vat_amount: number | null; total_amount: number | null } {
  let subtotal: number | null = null;
  let vat_amount: number | null = null;
  let total_amount: number | null = null;

  const footerRows = rows.slice(lastDataRowIdx + 1);
  for (const row of footerRows) {
    const text = row.map((t) => t.text.toLowerCase()).join(" ");
    const numbers = row
      .map((t) => {
        // Strip trailing "kr." or "kr" or "dkk" from tokens before parsing
        const cleaned = t.text.replace(/\s*(kr\.?|dkk)\s*$/i, "").trim();
        return parseDanishNumber(cleaned);
      })
      .filter((n): n is number => n !== null && n > 0);

    const isSubtotalRow = text.includes("ekskl") || text.includes("subtotal") || text.includes("varekøb") || text.includes("netto");
    const isVatRow = (
      text.includes("momsbeløb") ||
      text.includes("heraf moms") ||
      text.includes("moms 25") ||
      text.includes("udgående moms") ||
      ((text.includes("moms") || text.includes("vat")) && !text.includes("inkl") && !text.includes("ekskl") && !text.includes("momsfri"))
    );
    const isTotalRow = text.includes("inkl") || text.includes("total") || text.includes("betale") || text.includes("fakturabeløb");

    if (isSubtotalRow) {
      if (numbers.length > 0) subtotal = numbers[numbers.length - 1];
    } else if (isVatRow) {
      if (numbers.length > 0) vat_amount = numbers[numbers.length - 1];
    } else if (isTotalRow) {
      if (numbers.length > 0) total_amount = numbers[numbers.length - 1];
    }
  }

  return { subtotal, vat_amount, total_amount };
}

function normalizeFinancialTotals(
  totals: { subtotal: number | null; vat_amount: number | null; total_amount: number | null },
  lineItems: ParsedLineItem[]
): { subtotal: number | null; vat_amount: number | null; total_amount: number | null } {
  const lineSum = round2(lineItems.reduce((sum, li) => sum + (li.total_price || 0), 0));
  const hasLineSum = lineSum > 0;

  let { subtotal, vat_amount, total_amount } = totals;

  // Prefer line sum as subtotal fallback for invoices with clear line totals.
  if ((subtotal == null || subtotal <= 0) && hasLineSum) {
    subtotal = lineSum;
  }

  // Recover missing VAT. Danish invoices are almost always 25% unless explicitly VAT-free.
  if ((vat_amount == null || vat_amount <= 0) && subtotal != null && subtotal > 0) {
    if (total_amount != null && total_amount > subtotal + 0.1) {
      vat_amount = round2(total_amount - subtotal);
    } else {
      vat_amount = round2(subtotal * 0.25);
    }
  }

  // Recover missing total.
  if ((total_amount == null || total_amount <= 0) && subtotal != null && subtotal > 0) {
    const vat = vat_amount != null && vat_amount > 0 ? vat_amount : round2(subtotal * 0.25);
    vat_amount = vat;
    total_amount = round2(subtotal + vat);
  }

  // Fix contradictory totals (common OCR/parser issue: total equals subtotal while VAT exists).
  if (
    subtotal != null && subtotal > 0 &&
    vat_amount != null && vat_amount > 0 &&
    total_amount != null && total_amount > 0
  ) {
    const expectedTotal = round2(subtotal + vat_amount);
    const diff = Math.abs(expectedTotal - total_amount);

    if (diff > 0.1) {
      if (hasLineSum && Math.abs(lineSum - subtotal) <= 1.0) {
        total_amount = expectedTotal;
      } else if (hasLineSum && Math.abs(lineSum - total_amount) <= 1.0) {
        subtotal = lineSum;
        total_amount = round2(subtotal + vat_amount);
      }
    }
  }

  return { subtotal, vat_amount, total_amount };
}

// ─── Extract supplier info from header zone ───

function extractHeaderInfo(
  rows: TextToken[][],
  headerRowIdx: number,
  suppliers: { id: string; name: string; cvr?: string | null }[],
  templateName?: string
): { supplier_name: string | null; supplier_cvr: string | null; invoice_number: string | null; invoice_date: string | null } {
  const headerRows = rows.slice(0, headerRowIdx);
  const headerText = headerRows.flat().map((t) => t.text).join(" ");
  // Build full document text, then normalize split dates: "02 - 01 - 2026" → "02-01-2026"
  const rawFullText = rows.flat().map((t) => t.text).join(" ");
  const fullText = rawFullText.replace(/(\d{2})\s*[-]\s*(\d{2})\s*[-]\s*(\d{2,4})/g, "$1-$2-$3")
    .replace(/(\d{2})\s*[.]\s*(\d{2})\s*[.]\s*(\d{2,4})/g, "$1.$2.$3")
    .replace(/(\d{2})\s*[/]\s*(\d{2})\s*[/]\s*(\d{2,4})/g, "$1/$2/$3");

  let supplier_name: string | null = null;
  let supplier_cvr: string | null = null;
  let invoice_number: string | null = null;
  let invoice_date: string | null = null;

  const companyNoisePattern = /(faktura|invoice|ordrenr|bestilling|dato|date|cvr|moms|vat|kunde|customer|levering|delivery|adresse|address|telefon|phone|mail|e-mail|@|www\.|iban|swift|konto|reg\.|side\s*\d|page\s*\d|the fish project|bistro|helsingor|reffen|zoo)/i;
  const isLikelyCompanyName = (value: string): boolean => {
    const text = value.trim().replace(/\s+/g, " ");
    if (!text || text.length < 3 || text.length > 90) return false;
    if (companyNoisePattern.test(text)) return false;
    if (!/[A-Za-zÆØÅæøå]/.test(text)) return false;
    if (/^\d/.test(text)) return false;
    if (/\d{2}[./-]\d{2}[./-]\d{2,4}/.test(text)) return false;
    if (/\b\d{5,}\b/.test(text)) return false;
    return true;
  };

  const parseRowText = (row: TextToken[]) =>
    [...row]
      .sort((a, b) => a.x - b.x)
      .map((t) => t.text.trim())
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

  // ─── Supplier detection: CVR match first, then name match ───
  // Priority 1: CVR match (most reliable)
  for (const s of suppliers) {
    if (s.cvr && fullText.includes(s.cvr)) {
      supplier_name = s.name;
      supplier_cvr = s.cvr;
      break;
    }
  }

  // Parse CVR from header/full text even if supplier is unknown
  if (!supplier_cvr) {
    const cvrMatch = fullText.match(/\bcvr\s*(?:nr\.?|nummer)?\s*[:.]?\s*(\d{8})\b/i) || fullText.match(/\b(\d{8})\b/);
    if (cvrMatch) {
      supplier_cvr = cvrMatch[1];
    }
  }

  // Priority 2: Name match in header rows (above the table)
  if (!supplier_name) {
    // Sort by name length descending so "BC Catering" matches before "BC"
    const sortedSuppliers = [...suppliers].sort((a, b) => b.name.length - a.name.length);
    for (const s of sortedSuppliers) {
      if (headerText.toLowerCase().includes(s.name.toLowerCase())) {
        supplier_name = s.name;
        break;
      }
    }
  }

  // Priority 3: Name appears prominently in the top portion of the document
  // (first 5 rows only, to avoid matching delivery addresses lower in the doc)
  if (!supplier_name) {
    const topRows = rows.slice(0, Math.min(5, headerRowIdx));
    const topText = topRows.flat().map((t) => t.text).join(" ").toLowerCase();
    const sortedSuppliers = [...suppliers].sort((a, b) => b.name.length - a.name.length);
    for (const s of sortedSuppliers) {
      if (topText.includes(s.name.toLowerCase())) {
        supplier_name = s.name;
        break;
      }
    }
  }

  // Priority 4: Unknown-supplier fallback from header lines (for new suppliers)
  // Skip this for known templates (bc_weborder, samhandel) — the template hint will handle it
  const knownTemplates = ["bc_weborder", "samhandel"];
  if (!supplier_name && (!templateName || !knownTemplates.includes(templateName))) {
    const rowTexts = headerRows.map(parseRowText);

    // Strong hint: row above CVR line
    const cvrRowIdx = rowTexts.findIndex((r) => /\bcvr\b/i.test(r));
    if (cvrRowIdx > 0) {
      for (let i = cvrRowIdx - 1; i >= Math.max(0, cvrRowIdx - 3); i--) {
        if (isLikelyCompanyName(rowTexts[i])) {
          supplier_name = rowTexts[i];
          break;
        }
      }
    }

    // Generic top-header candidate if CVR-based lookup failed
    if (!supplier_name) {
      const candidate = rowTexts.find((r) => isLikelyCompanyName(r));
      if (candidate) supplier_name = candidate;
    }
  }

  // Try standard invoice number patterns
  const invoiceMatch = headerText.match(/(?:faktura|invoice)\s*(?:nr\.?|nummer|#)?\s*[:.]?\s*(\d{6,})/i);
  if (invoiceMatch) invoice_number = invoiceMatch[1];

  // Try BC web order: "Ordrenr. 29392915"
  if (!invoice_number) {
    const ordreMatch = headerText.match(/ordrenr\.?\s*(\d{6,})/i);
    if (ordreMatch) invoice_number = ordreMatch[1];
  }
  // Fallback: search full document for order number
  if (!invoice_number) {
    const ordreMatchFull = fullText.match(/ordrenr\.?\s*(\d{6,})/i);
    if (ordreMatchFull) invoice_number = ordreMatchFull[1];
  }

  // --- Date extraction ---
  console.log("[DateExtract] Header text (first 300):", headerText.substring(0, 300));
  console.log("[DateExtract] Full text (first 500):", fullText.substring(0, 500));

  // Priority 1: Look for labeled dates in full text
  const labeledDatePatterns = [
    /leveringsdato\s*[:.]?\s*(\d{2})[.\-/](\d{2})[.\-/](\d{2,4})/i,
    /ordredato\s*[:.]?\s*(\d{2})[.\-/](\d{2})[.\-/](\d{2,4})/i,
    /bestillingsdato\s*[:.]?\s*(\d{2})[.\-/](\d{2})[.\-/](\d{2,4})/i,
    /levering\s*[:.]?\s*(\d{2})[.\-/](\d{2})[.\-/](\d{2,4})/i,
    /dato\s*[:.]?\s*(\d{2})[.\-/](\d{2})[.\-/](\d{2,4})/i,
    /fakturadato\s*[:.]?\s*(\d{2})[.\-/](\d{2})[.\-/](\d{2,4})/i,
    /date\s*[:.]?\s*(\d{2})[.\-/](\d{2})[.\-/](\d{2,4})/i,
  ];

  for (const pattern of labeledDatePatterns) {
    const match = fullText.match(pattern);
    if (match) {
      const [, dd, mm, yy] = match;
      const yyyy = yy.length === 2 ? `20${yy}` : yy;
      invoice_date = `${yyyy}-${mm}-${dd}`;
      console.log(`[DateExtract] Found labeled date: ${invoice_date}`);
      break;
    }
  }

  // Priority 2: Any dd-mm-yyyy in header text
  if (!invoice_date) {
    const dateMatch = headerText.match(/(\d{2})[.\-/](\d{2})[.\-/](\d{2,4})/);
    if (dateMatch) {
      const [, dd, mm, yy] = dateMatch;
      const yyyy = yy.length === 2 ? `20${yy}` : yy;
      invoice_date = `${yyyy}-${mm}-${dd}`;
      console.log(`[DateExtract] Found header date: ${invoice_date}`);
    }
  }

  // Priority 3: Any dd-mm-yyyy in full document text
  if (!invoice_date) {
    const dateMatch = fullText.match(/(\d{2})[.\-/](\d{2})[.\-/](\d{2,4})/);
    if (dateMatch) {
      const [, dd, mm, yy] = dateMatch;
      const yyyy = yy.length === 2 ? `20${yy}` : yy;
      invoice_date = `${yyyy}-${mm}-${dd}`;
      console.log(`[DateExtract] Found fulltext date: ${invoice_date}`);
    }
  }

  // Priority 4: Look for a row containing a date label keyword + a date token on the same row
  if (!invoice_date) {
    const dateLabels = /leveringsdato|ordredato|bestillingsdato|fakturadato|levering|dato/i;
    for (const row of rows) {
      const rowText = row.map((t) => t.text).join(" ").toLowerCase();
      if (dateLabels.test(rowText)) {
        // Find a date token in this row
        for (const token of row) {
          const t = token.text.trim();
          const m = t.match(/^(\d{2})[.\-/](\d{2})[.\-/](\d{2,4})$/);
          if (m) {
            const [, dd, mm, yy] = m;
            const yyyy = yy.length === 2 ? `20${yy}` : yy;
            const monthNum = parseInt(mm, 10);
            const dayNum = parseInt(dd, 10);
            if (monthNum >= 1 && monthNum <= 12 && dayNum >= 1 && dayNum <= 31) {
              invoice_date = `${yyyy}-${mm}-${dd}`;
              console.log(`[DateExtract] Found row-label date: ${invoice_date} from row containing "${rowText.substring(0, 60)}"`);
              break;
            }
          }
        }
        if (invoice_date) break;
      }
    }
  }

  // Priority 5: Search individual tokens for standalone date patterns
  if (!invoice_date) {
    for (const row of rows) {
      for (const token of row) {
        const t = token.text.trim();
        const m = t.match(/^(\d{2})[.\-/](\d{2})[.\-/](\d{2,4})$/);
        if (m) {
          const [, dd, mm, yy] = m;
          const yyyy = yy.length === 2 ? `20${yy}` : yy;
          const monthNum = parseInt(mm, 10);
          const dayNum = parseInt(dd, 10);
          if (monthNum >= 1 && monthNum <= 12 && dayNum >= 1 && dayNum <= 31) {
            invoice_date = `${yyyy}-${mm}-${dd}`;
            console.log(`[DateExtract] Found token date: ${invoice_date} from "${t}"`);
            break;
          }
        }
      }
      if (invoice_date) break;
    }
  }

  if (!invoice_date) {
    console.warn("[DateExtract] No date found in document");
  }

  return { supplier_name, supplier_cvr, invoice_number, invoice_date };
}

// ─── Main parser ───

export function parseInvoiceFromTextLayer(
  pages: PageTextData[],
  suppliers: { id: string; name: string; cvr?: string | null }[] = []
): ParsedInvoice {
  // Collect all tokens, offsetting Y for multi-page support
  const allTokens: TextToken[] = [];
  let yOffset = 0;
  for (const page of pages) {
    for (const token of page.tokens) {
      allTokens.push({
        ...token,
        y: token.y + yOffset,
      });
    }
    yOffset += page.height;
  }

  const pageWidth = pages[0]?.width || 595;

  // Detect template
  const template = detectTemplate(allTokens);
  console.log("[TableParser] Detected template:", template.name);

  // Segment into rows
  const rows = segmentRows(allTokens, 3);
  console.log("[TableParser] Segmented into", rows.length, "rows");

  // Find table zones (supports multi-page)
  const zones = findTableZones(rows);
  if (zones.length === 0) {
    console.warn("[TableParser] Could not detect table zone, returning empty result");
    return {
      template: template.name,
      rows: [],
      headerTokens: [],
      footerTokens: [],
      line_items: [],
      subtotal: null,
      vat_amount: null,
      total_amount: null,
      supplier_name: null,
      supplier_cvr: null,
      invoice_number: null,
      invoice_date: null,
      currency: "DKK",
    };
  }

  console.log("[TableParser] Found", zones.length, "table zone(s)");

  // Collect all data rows across zones
  const allDataRows: TextToken[][] = [];
  for (const zone of zones) {
    console.log("[TableParser] Zone: data rows", zone.firstDataRowIdx, "-", zone.lastDataRowIdx);
    for (let i = zone.firstDataRowIdx; i <= zone.lastDataRowIdx; i++) {
      allDataRows.push(rows[i]);
    }
  }

  // Parse rows based on template
  const parsedRows: ParsedRow[] = [];
  const isSamhandel = template.name === "samhandel";
  const isBCWeborder = template.name === "bc_weborder";

  if (isSamhandel) {
    console.log("[TableParser] Using anchor-based Samhandel parser");
    let dataIdx = 0;
    for (const row of allDataRows) {
      const parsed = parseSamhandelRow(row, dataIdx);
      if (parsed) {
        parsedRows.push(parsed);
      }
      dataIdx++;
    }
  } else if (isBCWeborder) {
    console.log("[TableParser] Using BC Catering web order parser, pageWidth:", pageWidth);

    // ─── Column-aware multi-row grouping ───
    // BC weborder columns: Varenr | Beskrivelse | Mærke | Antal | Enhed | Enhedspris | Liniepris
    // A product entry starts with a row containing a product code (4+ digit first token)
    // and may span multiple Y-rows (e.g. description wrapping to next line).
    // We group all Y-rows for one product, then assign tokens to columns by x-position.

    // Step 1: Group consecutive rows into product entries
    const productGroups: TextToken[][] = [];
    let currentGroup: TextToken[] = [];

    for (const row of allDataRows) {
      const sorted = [...row].sort((a, b) => a.x - b.x);
      if (isHeaderRow(sorted)) continue;

      // Check if this row starts a new product (has a product code as first token)
      const firstToken = sorted[0]?.text.trim() || "";
      const startsNewProduct = /^\d{4,}$/.test(firstToken);

      if (startsNewProduct) {
        // Save previous group
        if (currentGroup.length > 0) {
          productGroups.push(currentGroup);
        }
        currentGroup = [...row];
      } else {
        // Continuation row — append tokens to current group
        currentGroup.push(...row);
      }
    }
    // Don't forget last group
    if (currentGroup.length > 0) {
      productGroups.push(currentGroup);
    }

    console.log(`[BCWeborder] Grouped ${allDataRows.length} Y-rows into ${productGroups.length} product entries`);

    // Step 2: Parse each product group using column x-positions
    for (let gi = 0; gi < productGroups.length; gi++) {
      const parsed = parseBCWeborderRow(productGroups[gi], gi, pageWidth);
      if (parsed) {
        parsedRows.push(parsed);
      }
    }
  } else {
    // ─── Layout detection for generic invoices ───
    const layoutType = detectLayoutType(allDataRows, pageWidth);
    console.log("[TableParser] Detected layout type:", layoutType);

    if (layoutType === "split") {
      // ─── SPLIT LAYOUT PARSER ───
      console.log("[TableParser] Using split-layout parser (numeric + description blocks matched by index)");
      const splitResult = parseSplitLayout(allDataRows, pageWidth);
      parsedRows.push(...splitResult.rows);
      if (splitResult.layoutNote) {
        console.warn("[TableParser]", splitResult.layoutNote);
      }
    } else if (layoutType === "multiline") {
      // ─── MULTILINE PARSER (code-anchored) ───
      console.log("[TableParser] Using multiline code-anchor parser");
      // Group rows by product code anchor, merge continuation lines
      const productGroups: TextToken[][] = [];
      let currentGroup: TextToken[] = [];

      for (const row of allDataRows) {
        const sorted = [...row].sort((a, b) => a.x - b.x);
        if (isHeaderRow(sorted)) continue;
        const firstToken = sorted[0]?.text.trim() || "";
        const startsNewProduct = /^\d{4,}$/.test(firstToken);

        if (startsNewProduct) {
          if (currentGroup.length > 0) productGroups.push(currentGroup);
          currentGroup = [...row];
        } else {
          currentGroup.push(...row);
        }
      }
      if (currentGroup.length > 0) productGroups.push(currentGroup);

      console.log(`[Multiline] Grouped into ${productGroups.length} product entries`);

      for (let gi = 0; gi < productGroups.length; gi++) {
        const parsed = parseSamhandelRow(productGroups[gi], gi);
        if (parsed) parsedRows.push(parsed);
      }
    } else {
      // ─── STANDARD COLUMN-BASED PARSER ───
      console.log("[TableParser] Using column-based generic parser");
      let columns = template.columns;
      const headerRow = rows[zones[0].headerRowIdx];
      const detectedCols = detectColumnsFromHeader(headerRow, pageWidth);
      if (detectedCols) {
        columns = detectedCols;
        console.log("[TableParser] Auto-detected columns from header");
      }

      for (const row of allDataRows) {
        const parsed = parseGenericRow(row, columns, pageWidth);
        if (parsed) {
          parsedRows.push(parsed);
        }
      }
    }
  }

  // Convert to typed line items — require at least a line_total OR (quantity + unit_price)
  const line_items: ParsedLineItem[] = parsedRows
    .filter((r) => {
      const hasTotal = !!r.line_total && parseDanishNumber(r.line_total) !== null;
      const hasQtyAndPrice = !!r.quantity && !!r.unit_price &&
        parseDanishNumber(r.quantity) !== null && parseDanishNumber(r.unit_price) !== null;
      return hasTotal || hasQtyAndPrice;
    })
    .map((r) => {
      const qty = parseDanishNumber(r.quantity);
      let unitPrice = parseDanishNumber(r.unit_price);
      let totalPrice = parseDanishNumber(r.line_total);

      // Rule 1: If line_total is missing but qty and unit_price exist, calculate it
      if (totalPrice == null && qty != null && unitPrice != null) {
        totalPrice = Math.round(qty * unitPrice * 100) / 100;
      }

      // Rule 2: Numeric repair — OCR drops leading digits from thousands
      // e.g. "1.230,00" → OCR reads "230,00". Detect and fix.
      if (totalPrice != null && qty != null && unitPrice != null) {
        const expected = Math.round(qty * unitPrice * 100) / 100;
        const diff = Math.abs(totalPrice - expected);
        // Only repair if difference > 30% of expected and total < expected
        if (expected > 0 && diff > expected * 0.3 && totalPrice < expected) {
          // Try prepending digits: 230 → 1230, 320 → 1320, etc.
          for (const prefix of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
            const magnitude = Math.pow(10, Math.floor(Math.log10(totalPrice) + 1));
            const corrected = prefix * magnitude + totalPrice;
            if (Math.abs(corrected - expected) <= 0.05) {
              console.log(`[NumericRepair] Fixed total: ${totalPrice} → ${corrected} (expected ${expected})`);
              totalPrice = corrected;
              break;
            }
          }
          // Also try: total might be missing thousands (e.g. 230 should be 1230)
          if (Math.abs(totalPrice - expected) > 0.05) {
            const corrected = totalPrice + 1000;
            if (Math.abs(corrected - expected) <= 0.05) {
              console.log(`[NumericRepair] Fixed total +1000: ${totalPrice} → ${corrected}`);
              totalPrice = corrected;
            }
          }
        }
      }

      // NOTE: Disabled the old qty=1 leading-digit prepend heuristic because it causes
      // false positives on web orders (e.g. real 85,01 becomes incorrect 185,01).
      // We now rely on column-aware parsing and explicit merge fixes instead.

      return {
        product_code: r.code || null,
        description: r.description,
        producer: r.producer || null,
        quantity: qty,
        unit: r.unit || null,
        raw_unit: r.unit || null,
        normalized_unit: normalizeUnit(r.unit),
        unit_price: unitPrice,
        total_price: totalPrice,
        discount: parseDanishNumber(r.discount),
        vat_percent: parseDanishNumber(r.vat_pct),
        _row_y: r.y,
      };
    });

  // Extract header info (from first zone)
  const headerInfo = extractHeaderInfo(rows, zones[0].headerRowIdx, suppliers, template.name);

  // Template-based supplier hint: if template is known and supplier wasn't found, infer it
  if (!headerInfo.supplier_name) {
    const templateSupplierHints: Record<string, string> = {
      bc_weborder: "BC Catering",
      samhandel: "Samhandel",
    };
    const hint = templateSupplierHints[template.name];
    if (hint) {
      const match = suppliers.find((s) => s.name.toLowerCase() === hint.toLowerCase());
      if (match) {
        headerInfo.supplier_name = match.name;
      }
    }
  }

  // Fallback: If no invoice_date from header, use the first delivery date found in Samhandel rows
  if (!headerInfo.invoice_date && isSamhandel) {
    for (const row of allDataRows) {
      const sorted = [...row].sort((a, b) => a.x - b.x);
      for (const token of sorted) {
        const t = token.text.trim();
        const m = t.match(/^(\d{2})-(\d{2})-(\d{4})$/);
        if (m) {
          headerInfo.invoice_date = `${m[3]}-${m[2]}-${m[1]}`;
          console.log(`[DateExtract] Fallback: using first row delivery date: ${headerInfo.invoice_date}`);
          break;
        }
      }
      if (headerInfo.invoice_date) break;
    }
  }

  // Extract footer totals (from last zone)
  const lastZone = zones[zones.length - 1];
  const rawTotals = extractFooterTotals(rows, lastZone.lastDataRowIdx);
  const totals = normalizeFinancialTotals(rawTotals, line_items);

  console.log("[TableParser] Parsed", line_items.length, "line items");
  console.log("[TableParser] Totals:", { raw: rawTotals, normalized: totals });

  return {
    template: template.name,
    rows: parsedRows,
    headerTokens: rows.slice(0, zones[0].headerRowIdx).flat(),
    footerTokens: rows.slice(lastZone.lastDataRowIdx + 1).flat(),
    line_items,
    ...totals,
    ...headerInfo,
    currency: "DKK",
  };
}
