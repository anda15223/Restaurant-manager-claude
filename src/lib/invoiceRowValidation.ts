/**
 * Row-level invoice validation engine.
 * Analyses each extracted line for arithmetic consistency, decimal errors,
 * unit plausibility, and generates confidence scores + suggested corrections.
 */

export interface LineItem {
  description: string;
  product_code?: string | null;
  quantity?: number | null;
  unit?: string | null;
  raw_unit?: string | null;
  normalized_unit?: string | null;
  unit_category?: string | null;
  unit_price?: number | null;
  discount?: number | null;
  total_price?: number | null;
  is_vat?: boolean;
}

export interface RowSuggestion {
  field: string;
  extracted: string;
  suggested: string;
  reason: string;
}

export interface RowAnalysis {
  index: number;
  confidence: number; // 0–100
  arithmeticOk: boolean;
  arithmeticDiff: number; // qty*price - total
  mismatchContribution: number; // how much this row adds/removes from subtotal diff
  issues: RowIssue[];
  suggestions: RowSuggestion[];
}

export interface RowIssue {
  type: "error" | "warning" | "info";
  category: "arithmetic" | "decimal" | "unit" | "missing" | "duplicate" | "range" | "column_shift" | "unit_unrecognized" | "conversion_missing";
  message: string;
  field?: string;
}

// Common Danish wholesale units
const WHOLE_UNITS = new Set([
  "STK", "BG", "SA", "DÅSE", "DASE", "KASSE", "KRT", "BAKKE", "PAKKE",
  "BDT", "DS", "FL", "BO", "PS", "POSE", "PK", "LITER", "BØTTE", "BOTTE",
  "GL", "SP", "RL", "ARK", "POS", "PKG", "FLASKE", "RULLE", "PORTION",
  "SPAND", "BUNDT", "BOKS", "DUNKE", "KS", "TUBE", "PALLE",
  // BC Catering web order units
  "SÆK", "DK", "BT", "ÆSK", "BK",
  // English equivalents
  "PACKAGES", "PACK", "PIECES", "BOXES", "CARTONS", "BAGS", "BOTTLES", "CANS",
]);
const FRACTIONAL_UNITS = new Set(["KG", "G", "L", "ML", "CL", "LTR"]);
const ALL_KNOWN_UNITS = new Set([...WHOLE_UNITS, ...FRACTIONAL_UNITS]);

/**
 * Detect if a value looks like a decimal-shifted version of another.
 * e.g. 4.71 vs 47.10, 132.00 vs 1320.00
 */
function detectDecimalShift(extracted: number, reference: number): { shifted: boolean; factor: number } | null {
  if (extracted === 0 || reference === 0) return null;
  for (const factor of [10, 100, 0.1, 0.01]) {
    const adjusted = Math.round(extracted * factor * 100) / 100;
    if (Math.abs(adjusted - reference) <= 0.10) {
      return { shifted: true, factor };
    }
  }
  return null;
}

/**
 * Detect if quantity+unit might be confused (e.g. 40 BG → 4 KG)
 */
function detectUnitConfusion(qty: number, unit: string, total: number, unitPrice: number): RowSuggestion | null {
  if (!unit || !unitPrice || unitPrice === 0) return null;

  // If math doesn't work, try alternative qty/unit combos
  const expected = Math.round(qty * unitPrice * 100) / 100;
  const diff = Math.abs(expected - total);
  if (diff <= 0.10) return null; // Math works, no confusion

  // Try: qty was divided by 10 and unit changed (40 BG → 4 KG)
  const impliedQty = Math.round((total / unitPrice) * 1000) / 1000;
  if (Math.abs(impliedQty - qty) > 0.5) {
    // Check if multiplying qty by 10 and using a whole unit fixes it
    const qty10 = qty * 10;
    const expected10 = Math.round(qty10 * unitPrice * 100) / 100;
    if (Math.abs(expected10 - total) <= 0.10 && FRACTIONAL_UNITS.has(unit)) {
      // Likely: e.g. 4 KG should be 40 BG
      return {
        field: "quantity+unit",
        extracted: `${qty} ${unit}`,
        suggested: `${qty10} BG`,
        reason: `${qty} ${unit} × ${unitPrice} ≠ ${total}. ${qty10} BG × ${unitPrice} = ${expected10.toFixed(2)} ✓`,
      };
    }
  }

  return null;
}

/** Detect if a line is a discount/rabat line */
function isDiscountLine(item: LineItem): boolean {
  const desc = (item.description || "").toLowerCase().trim();
  return /^(rabat|samlet\s*rabat|mængderabat|discount|total\s*rabat)/.test(desc) ||
         (item.product_code || "").toUpperCase() === "RABAT";
}

/**
 * Full row-level analysis of invoice line items.
 */
export function analyzeRows(
  lines: LineItem[],
  extractedSubtotal: number | null
): RowAnalysis[] {
  const analyses: RowAnalysis[] = [];
  const lineSumExVat = lines.filter(l => !l.is_vat).reduce((s, l) => s + (l.total_price || 0), 0);
  const subtotalDiff = extractedSubtotal != null ? lineSumExVat - extractedSubtotal : 0;
  const subtotalGap = Math.abs(subtotalDiff);
  // When there's a subtotal gap, ALL rows are unverified — compute a global penalty
  const hasSubtotalGap = extractedSubtotal != null && subtotalGap > 0.10;
  // Penalty scales: small gap → small penalty, large gap → large penalty
  // e.g. 106 DKK gap on 2000 DKK subtotal ≈ 5% → moderate penalty
  const gapRatio = hasSubtotalGap && lineSumExVat > 0 ? subtotalGap / lineSumExVat : 0;
  // Cap at 50 points deduction for very large gaps
  const globalGapPenalty = hasSubtotalGap ? Math.min(50, Math.round(gapRatio * 500)) : 0;

  lines.forEach((item, i) => {
    if (item.is_vat) return;

    // ─── Discount/rabat lines: auto-pass with high confidence ───
    if (isDiscountLine(item)) {
      analyses.push({
        index: i,
        confidence: 95,
        arithmeticOk: true,
        arithmeticDiff: 0,
        mismatchContribution: 0,
        issues: [],
        suggestions: [],
      });
      return;
    }

    const issues: RowIssue[] = [];
    const suggestions: RowSuggestion[] = [];
    let confidenceDeductions = 0;

    // ─── 0. Subtotal gap penalty ───
    // When line sum ≠ extracted subtotal, reduce confidence slightly but
    // do NOT add a per-row issue — the gap is a global problem, not row-specific.
    // Only rows with actual arithmetic mismatches should be flagged as suspicious.
    if (hasSubtotalGap) {
      confidenceDeductions += globalGapPenalty;
    }

    const qty = item.quantity;
    const price = item.unit_price;
    const total = item.total_price;
    const unit = item.unit?.toUpperCase() || "";

    // ─── 1. Arithmetic validation ───
    // Accept TWO formulas:
    //   A: qty × unit_price - discount = total_price
    //   B: qty × unit_price = total_price (discount is informational / already included)
    let arithmeticOk = true;
    let arithmeticDiff = 0;
    const TOLERANCE = 0.05;
    const discount = Math.abs(item.discount || 0);
    if (qty != null && price != null && total != null) {
      const expectedWithDiscount = Math.round((qty * price - discount) * 100) / 100;
      const expectedNoDiscount = Math.round((qty * price) * 100) / 100;
      const diffWithDiscount = Math.abs(total - expectedWithDiscount);
      const diffNoDiscount = Math.abs(total - expectedNoDiscount);

      // Row is OK if EITHER formula matches within tolerance
      if (diffWithDiscount <= TOLERANCE || diffNoDiscount <= TOLERANCE) {
        arithmeticOk = true;
        arithmeticDiff = 0;
      } else {
        arithmeticOk = false;
        // Report the closer formula
        const bestDiff = Math.min(diffWithDiscount, diffNoDiscount);
        const bestExpected = diffWithDiscount <= diffNoDiscount ? expectedWithDiscount : expectedNoDiscount;
        arithmeticDiff = Math.round((total - bestExpected) * 100) / 100;
        issues.push({
          type: "warning",
          category: "arithmetic",
          message: `${qty} × ${price.toFixed(2)}${discount > 0 ? ` (disc ${discount.toFixed(2)})` : ''} ≈ ${bestExpected.toFixed(2)}, but line total is ${total.toFixed(2)} (Δ${arithmeticDiff > 0 ? "+" : ""}${arithmeticDiff.toFixed(2)})`,
          field: "total_price",
        });
        confidenceDeductions += 20;

        // ─── Column-shift detection ───
        const impliedPrice = Math.round(((total + discount) / qty) * 100) / 100;
        if (impliedPrice !== price && Number.isFinite(impliedPrice) && impliedPrice > 0) {
          const impliedCheck = Math.round((qty * impliedPrice - discount) * 100) / 100;
          if (Math.abs(impliedCheck - total) <= TOLERANCE) {
            issues.push({
              type: "warning",
              category: "column_shift",
              message: `Verify unit price: ${qty} × ${impliedPrice.toFixed(2)} - ${discount.toFixed(2)} = ${total.toFixed(2)} would match`,
              field: "unit_price",
            });
            confidenceDeductions += 10;
          }
        }
      }
    }

    // ─── 2. Decimal shift detection ───
    if (price != null && total != null && qty != null && qty > 0 && !arithmeticOk) {
      // Check if unit_price has a decimal shift
      const impliedPrice = Math.round((total / qty) * 100) / 100;
      const shift = detectDecimalShift(price, impliedPrice);
      if (shift) {
        issues.push({
          type: "error",
          category: "decimal",
          message: `Likely decimal error: unit price ${price.toFixed(2)} may be ${impliedPrice.toFixed(2)} (×${shift.factor})`,
          field: "unit_price",
        });
        suggestions.push({
          field: "unit_price",
          extracted: price.toFixed(2),
          suggested: impliedPrice.toFixed(2),
          reason: `${qty} × ${impliedPrice.toFixed(2)} = ${total.toFixed(2)} ✓`,
        });
        confidenceDeductions += 25;
      }

      // Check if total_price has a decimal shift relative to expected
      const expected = Math.round(qty * price * 100) / 100;
      const totalShift = detectDecimalShift(total, expected);
      if (totalShift && !shift) {
        issues.push({
          type: "error",
          category: "decimal",
          message: `Likely decimal error: total ${total.toFixed(2)} may be ${expected.toFixed(2)}`,
          field: "total_price",
        });
        suggestions.push({
          field: "total_price",
          extracted: total.toFixed(2),
          suggested: expected.toFixed(2),
          reason: `${qty} × ${price.toFixed(2)} = ${expected.toFixed(2)}`,
        });
        confidenceDeductions += 25;
      }
    }

    // ─── 3. Quantity/unit validation ───
    if (unit && qty != null && total != null && price != null) {
      const unitSuggestion = detectUnitConfusion(qty, unit, total, price);
      if (unitSuggestion) {
        issues.push({
          type: "error",
          category: "unit",
          message: `Suspicious unit: ${qty} ${unit} doesn't match line total. Possibly ${unitSuggestion.suggested}`,
          field: "quantity",
        });
        suggestions.push(unitSuggestion);
        confidenceDeductions += 30;
      }

      // Whole units should have integer quantities
      if (WHOLE_UNITS.has(unit) && qty !== Math.floor(qty)) {
        issues.push({
          type: "warning",
          category: "unit",
          message: `Unit ${unit} typically has whole-number quantities, but got ${qty}`,
          field: "quantity",
        });
        confidenceDeductions += 10;
      }
    }

    if (!unit) {
      issues.push({ type: "warning", category: "missing", message: "Missing unit", field: "unit" });
      confidenceDeductions += 5;
    } else if (!ALL_KNOWN_UNITS.has(unit) && !item.normalized_unit) {
      // Only flag as unknown if the unit wasn't successfully normalized via the dictionary
      issues.push({ type: "warning", category: "unit_unrecognized", message: `Unknown unit: ${unit} — needs admin review`, field: "unit" });
      confidenceDeductions += 8;
    }

    // ─── Check raw_unit vs normalized_unit ───
    if (item.raw_unit && !item.normalized_unit) {
      issues.push({ type: "warning", category: "unit_unrecognized", message: `Raw unit "${item.raw_unit}" not in dictionary`, field: "unit" });
      confidenceDeductions += 10;
    }

    // ─── 4. Missing field validation ───
    if (qty == null && qty !== 0) {
      issues.push({ type: "warning", category: "missing", message: "Missing quantity", field: "quantity" });
      confidenceDeductions += 10;
    }
    if (!item.description) {
      issues.push({ type: "error", category: "missing", message: "Missing product description", field: "description" });
      confidenceDeductions += 15;
    }

    // ─── 5. Range validation ───
    if (price != null && price < 0) {
      issues.push({ type: "warning", category: "range", message: "Negative unit price", field: "unit_price" });
      confidenceDeductions += 10;
    }
    if (price != null && price > 50000) {
      issues.push({ type: "warning", category: "range", message: "Unusually high unit price", field: "unit_price" });
      confidenceDeductions += 5;
    }

    // ─── 6. Duplicate detection ───
    const dupes = lines.filter((l, j) => j !== i && !l.is_vat && l.description === item.description && item.description);
    if (dupes.length > 0) {
      issues.push({ type: "warning", category: "duplicate", message: "Duplicate product description", field: "description" });
      confidenceDeductions += 5;
    }

    // ─── 7. Suggested correction: recalculate total from qty × price if subtotal known ───
    if (!arithmeticOk && qty != null && price != null && total != null && extractedSubtotal != null) {
      const recalcTotal = Math.round(qty * price * 100) / 100;
      // If using recalculated total gets us closer to subtotal, suggest it
      const currentError = Math.abs(lineSumExVat - extractedSubtotal);
      const withRecalc = Math.abs((lineSumExVat - total + recalcTotal) - extractedSubtotal);
      if (withRecalc < currentError) {
        suggestions.push({
          field: "total_price",
          extracted: total.toFixed(2),
          suggested: recalcTotal.toFixed(2),
          reason: `Recalculated from ${qty} × ${price.toFixed(2)}. Would reduce subtotal error by ${(currentError - withRecalc).toFixed(2)} DKK`,
        });
      }
    }

    // ─── Mismatch contribution ───
    // How much does this row's arithmetic error contribute to the total subtotal difference?
    let mismatchContribution = 0;
    if (!arithmeticOk && extractedSubtotal != null && subtotalDiff !== 0) {
      // The row's arithmetic diff represents extra/missing amount
      mismatchContribution = arithmeticDiff;
    }

    // ─── Confidence score ───
    const confidence = Math.max(0, Math.min(100, 100 - confidenceDeductions));

    analyses.push({
      index: i,
      confidence,
      arithmeticOk,
      arithmeticDiff,
      mismatchContribution,
      issues,
      suggestions,
    });
  });

  return analyses;
}

/**
 * Rank suspicious rows by likelihood of causing the subtotal mismatch.
 * Only includes rows with actual per-row issues (arithmetic, decimal, unit, missing, etc.)
 * Returns rows sorted by |mismatchContribution| descending.
 */
export function rankSuspiciousRows(analyses: RowAnalysis[]): RowAnalysis[] {
  return analyses
    .filter(a => a.issues.length > 0 || !a.arithmeticOk)
    .sort((a, b) => Math.abs(b.mismatchContribution) - Math.abs(a.mismatchContribution));
}

/**
 * Check if the sum of mismatch contributions explains the subtotal difference.
 */
export function reconciliationSummary(
  analyses: RowAnalysis[],
  lineSumExVat: number,
  extractedSubtotal: number | null
): {
  totalDiff: number;
  explainedByRows: number;
  unexplained: number;
  isFullyExplained: boolean;
} {
  const totalDiff = extractedSubtotal != null ? lineSumExVat - extractedSubtotal : 0;
  const explainedByRows = analyses.reduce((s, a) => s + a.mismatchContribution, 0);
  const unexplained = Math.round((totalDiff - explainedByRows) * 100) / 100;
  return {
    totalDiff: Math.round(totalDiff * 100) / 100,
    explainedByRows: Math.round(explainedByRows * 100) / 100,
    unexplained,
    isFullyExplained: Math.abs(unexplained) <= 0.10,
  };
}
