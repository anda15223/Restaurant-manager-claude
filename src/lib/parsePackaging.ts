/**
 * Auto-detect packaging information from invoice line descriptions.
 * Extracts piece counts, volumes, weights, and multipliers.
 */

export type BaseUnit = "pcs" | "ml" | "kg" | "liter";

export interface PackagingDetection {
  /** The purchase unit name (package, flaske, kolli, etc.) */
  purchaseUnit: string;
  /** Total quantity in base units contained in 1 purchase unit */
  containsQty: number | null;
  /** The base unit type */
  baseUnit: BaseUnit | null;
  /** Multiplier (e.g. 6 flasker) */
  multiplier: number | null;
  /** 0-1 confidence score */
  confidence: number;
  /** Human-readable explanation notes */
  notes: string[];
}

/** Parse a number that may use comma as decimal separator */
function toNumber(value: string): number {
  const cleaned = value.replace(/\s/g, "");
  // Handle "1.000,5" → 1000.5
  if (cleaned.includes(",") && cleaned.includes(".")) {
    return parseFloat(cleaned.replace(/\./g, "").replace(",", "."));
  }
  // "1,5" → 1.5 (decimal) vs "1,000" → 1000 (thousands)
  if (cleaned.includes(",")) {
    const parts = cleaned.split(",");
    if (parts[1] && parts[1].length <= 2) {
      return parseFloat(cleaned.replace(",", "."));
    }
    return parseFloat(cleaned.replace(/,/g, ""));
  }
  return parseFloat(cleaned);
}

/**
 * Detect packaging from an invoice line description.
 * 
 * Examples:
 *   "Klodsbundspose, 22x12,5x35cm – 300 stk"     → 300 pcs, high confidence
 *   "Glasrens, 750ml – 6 flasker"                  → 4500 ml, high confidence
 *   "Alubakke, 850 ml, 1 aluminium"                → 850 ml, medium confidence
 *   "Åndedrætværn, 3M, 8822"                       → null (no packaging info)
 */
export function detectPackaging(description: string, invoiceUnit?: string): PackagingDetection {
  const text = description.toLowerCase().replace(/\s+/g, " ").trim();

  let containsQty: number | null = null;
  let baseUnit: BaseUnit | null = null;
  let multiplier: number | null = null;
  let purchaseUnit = "package";
  const notes: string[] = [];
  let confidence = 0;

  // ─── 1. Detect piece counts: "300 stk", "1000 stk", "12 stk" ───
  const pieceMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:stk|pcs|pieces?|styks?|enheder)\b/);
  if (pieceMatch) {
    containsQty = toNumber(pieceMatch[1]);
    baseUnit = "pcs";
    confidence += 0.5;
    notes.push(`Piece count: ${containsQty} pcs`);
  }

  // ─── 2. Detect volume: "750 ml", "1000 ml" ───
  const mlMatch = text.match(/(\d+(?:[.,]\d+)?)\s*ml\b/);
  if (mlMatch) {
    if (!containsQty) {
      containsQty = toNumber(mlMatch[1]);
      baseUnit = "ml";
    }
    confidence += 0.5;
    notes.push(`Volume: ${toNumber(mlMatch[1])} ml`);
  }

  // ─── 3. Detect liters: "10 l", "5 liter" ───
  const literMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:l|liter|litre|lt)\b/i);
  if (!mlMatch && literMatch) {
    const liters = toNumber(literMatch[1]);
    if (!containsQty) {
      containsQty = liters;
      baseUnit = "liter";
    }
    confidence += 0.5;
    notes.push(`Volume: ${liters} liter`);
  }

  // ─── 4. Detect weight: "2 kg", "500 g" ───
  const kgMatch = text.match(/(\d+(?:[.,]\d+)?)\s*kg\b/);
  const gMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:gr?|gram)\b/i);
  if (kgMatch) {
    const kg = toNumber(kgMatch[1]);
    if (!containsQty) {
      containsQty = kg;
      baseUnit = "kg";
    }
    confidence += 0.5;
    notes.push(`Weight: ${kg} kg`);
  } else if (gMatch && !mlMatch) {
    const g = toNumber(gMatch[1]);
    if (!containsQty) {
      containsQty = g / 1000;
      baseUnit = "kg";
    }
    confidence += 0.4;
    notes.push(`Weight: ${g}g (${(g / 1000).toFixed(2)} kg)`);
  }

  // ─── 5. Detect multiplier: "6 flasker", "12 dåser", "4 poser" ───
  const multiPackPatterns = [
    /(\d+(?:[.,]\d+)?)\s*(flasker?|bottles?)\b/i,
    /(\d+(?:[.,]\d+)?)\s*(dåser?|cans?|bokser?)\b/i,
    /(\d+(?:[.,]\d+)?)\s*(poser?|bags?|påsar?)\b/i,
    /(\d+(?:[.,]\d+)?)\s*(pakker?|packs?)\b/i,
    /(\d+(?:[.,]\d+)?)\s*(kartoner?|cartons?|kasser?|cases?)\b/i,
    /(\d+(?:[.,]\d+)?)\s*(dunke?|canist(?:er|re)?)\b/i,
    /(\d+(?:[.,]\d+)?)\s*(ruller?|rolls?)\b/i,
    /(\d+(?:[.,]\d+)?)\s*(bakker?|trays?)\b/i,
    /(\d+(?:[.,]\d+)?)\s*(tuber?|tubes?)\b/i,
    /(\d+(?:[.,]\d+)?)\s*x\s*\d/i, // "6x750ml"
  ];

  for (const pattern of multiPackPatterns) {
    const match = text.match(pattern);
    if (match) {
      multiplier = toNumber(match[1]);
      const rawUnit = match[2];
      // Normalize Danish plurals: "flasker" → "flaske", etc.
      purchaseUnit = rawUnit?.replace(/r$/, "").replace(/er$/, "e") || "package";
      confidence += 0.2;
      notes.push(`Multiplier: ${multiplier} ${rawUnit}`);
      break;
    }
  }

  // ─── 6. Combined logic: multiply if both found ───
  if (containsQty !== null && baseUnit && multiplier !== null && multiplier > 1) {
    containsQty = containsQty * multiplier;
    confidence += 0.2;
    notes.push(`Combined: ${containsQty} ${baseUnit}`);
  }

  // If only multiplier found without measurable base unit → treat as piece count
  if (multiplier !== null && multiplier > 1 && containsQty === null) {
    containsQty = multiplier;
    baseUnit = "pcs";
    confidence += 0.1;
    notes.push(`Multiplier as piece count: ${multiplier} pcs`);
  }

  // If invoice unit is stk but no qty detected → 1 pcs
  if (containsQty === null && invoiceUnit && /^(stk|pcs|piece|pieces?)$/i.test(invoiceUnit.trim())) {
    containsQty = 1;
    baseUnit = "pcs";
    notes.push("Default: 1 piece (no packaging detected)");
  }

  return {
    purchaseUnit,
    containsQty,
    baseUnit,
    multiplier,
    confidence: Math.min(confidence, 1),
    notes,
  };
}

// ─── Line normalization ───

export interface NormalizeLineInput {
  lineTotal: number;
  invoiceQty: number;
  detectedContainsQty: number | null;
  detectedBaseUnit: BaseUnit | null;
  grossWeight?: number | null;
  netWeight?: number | null;
}

export interface NormalizeLineOutput {
  normalizedQty: number | null;
  normalizedUnit: BaseUnit | null;
  normalizedUnitCost: number | null;
  yieldRatio: number | null;
}

/**
 * Normalize a purchase line to base units.
 * Priority: net weight → packaging detection → null
 */
export function normalizePurchaseLine(input: NormalizeLineInput): NormalizeLineOutput {
  const { lineTotal, invoiceQty, detectedContainsQty, detectedBaseUnit, grossWeight, netWeight } = input;

  // Priority 1: yield-based (seafood, etc.) — use net weight
  if (netWeight && netWeight > 0) {
    const yieldRatio = grossWeight && grossWeight > 0 ? netWeight / grossWeight : null;
    return {
      normalizedQty: netWeight,
      normalizedUnit: "kg",
      normalizedUnitCost: lineTotal / netWeight,
      yieldRatio,
    };
  }

  // Priority 2: packaging conversion
  if (detectedContainsQty && detectedBaseUnit) {
    const normalizedQty = invoiceQty * detectedContainsQty;
    return {
      normalizedQty,
      normalizedUnit: detectedBaseUnit,
      normalizedUnitCost: normalizedQty > 0 ? lineTotal / normalizedQty : null,
      yieldRatio: null,
    };
  }

  return {
    normalizedQty: null,
    normalizedUnit: null,
    normalizedUnitCost: null,
    yieldRatio: null,
  };
}
