/**
 * Multi-level packaging conversion engine.
 *
 * Supports hierarchical chains like:
 *   KRT → BK → kg
 *   (1 KRT = 4 BK, 1 BK = 1.5 kg)
 *
 * Given conversions for a product, resolves any unit down to the product's
 * base unit (kg, g, liter, ml, pcs) by walking the chain.
 */

export interface PackConversionRow {
  normalized_unit: string;   // the pack unit, e.g. "KRT"
  base_unit: string;         // what it converts to, e.g. "BK" or "kg"
  quantity_per_pack: number; // multiplier, e.g. 4
  supplier_id?: string | null;
  effective_from?: string | null;
  effective_to?: string | null;
}

const STANDARD_BASE_UNITS = new Set(["kg", "g", "liter", "litre", "l", "ml", "pcs"]);

/**
 * Filter conversions by effective date range.
 * If a conversion has no effective_from/effective_to, it is always valid.
 */
function filterByEffectiveDate(
  conversions: PackConversionRow[],
  referenceDate?: string | null
): PackConversionRow[] {
  if (!referenceDate) return conversions;
  const ref = referenceDate; // ISO date string e.g. "2026-03-25"
  return conversions.filter((c) => {
    if (c.effective_from && ref < c.effective_from) return false;
    if (c.effective_to && ref > c.effective_to) return false;
    return true;
  });
}

/**
 * Build a lookup map from normalized_unit → { target, multiplier }
 * If multiple conversions exist for the same unit, supplier-specific ones
 * take priority when a supplierId is provided.
 * Filters by effective date when provided.
 */
function buildConversionMap(
  conversions: PackConversionRow[],
  supplierId?: string | null,
  referenceDate?: string | null
): Map<string, { target: string; multiplier: number }> {
  const filtered = filterByEffectiveDate(conversions, referenceDate);
  const map = new Map<string, { target: string; multiplier: number }>();

  // 1) Add ALL conversions as initial fallback (first-come wins within this pass)
  for (const c of filtered) {
    const key = c.normalized_unit.toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        target: c.base_unit.toLowerCase(),
        multiplier: Number(c.quantity_per_pack),
      });
    }
  }

  // 2) Global conversions (supplier_id is null) override supplier-specific fallbacks
  for (const c of filtered) {
    if (!c.supplier_id) {
      map.set(c.normalized_unit.toLowerCase(), {
        target: c.base_unit.toLowerCase(),
        multiplier: Number(c.quantity_per_pack),
      });
    }
  }

  // 3) When a specific supplier is requested, their overrides take highest priority
  if (supplierId) {
    for (const c of filtered) {
      if (c.supplier_id === supplierId) {
        map.set(c.normalized_unit.toLowerCase(), {
          target: c.base_unit.toLowerCase(),
          multiplier: Number(c.quantity_per_pack),
        });
      }
    }
  }

  return map;
}

/**
 * Resolve a unit+quantity to the product's base unit by walking the
 * conversion chain. Returns the resolved quantity in the final base unit.
 *
 * Example:
 *   resolveToBaseUnit("KRT", 1, conversions)
 *   With KRT→4 BK, BK→1.5 kg → returns { qty: 6, unit: "kg" }
 *
 * If no conversion exists, returns the original qty and unit.
 * Protects against circular references (max 10 hops).
 */
export function resolveToBaseUnit(
  unit: string,
  qty: number,
  conversions: PackConversionRow[],
  supplierId?: string | null,
  referenceDate?: string | null
): { qty: number; unit: string } {
  const map = buildConversionMap(conversions, supplierId, referenceDate);
  let currentUnit = unit.toLowerCase();
  let currentQty = qty;
  const visited = new Set<string>();

  while (!STANDARD_BASE_UNITS.has(currentUnit) && visited.size < 10) {
    if (visited.has(currentUnit)) break; // circular
    visited.add(currentUnit);

    const conv = map.get(currentUnit);
    if (!conv) break; // no conversion defined — stop

    currentQty *= conv.multiplier;
    currentUnit = conv.target;
  }

  return { qty: currentQty, unit: currentUnit };
}

/**
 * Get the full multiplier from a given unit all the way down to the
 * product's base unit. Returns null if no path exists.
 */
export function getFullMultiplier(
  unit: string,
  conversions: PackConversionRow[],
  supplierId?: string | null,
  referenceDate?: string | null
): number | null {
  const result = resolveToBaseUnit(unit, 1, conversions, supplierId, referenceDate);
  // If we ended on the same unit, no conversion path exists
  if (result.unit === unit.toLowerCase() && !STANDARD_BASE_UNITS.has(unit.toLowerCase())) {
    return null;
  }
  return result.qty;
}

/**
 * Check if a unit is a standard base unit.
 */
export function isStandardBaseUnit(unit: string): boolean {
  return STANDARD_BASE_UNITS.has(unit.toLowerCase());
}

/**
 * Get all unique packaging unit names defined for a product
 * (the normalized_unit values).
 */
export function getDefinedPackUnits(conversions: PackConversionRow[]): string[] {
  const units = new Set<string>();
  for (const c of conversions) {
    units.add(c.normalized_unit);
  }
  return Array.from(units);
}

// ─── 3-Level Decomposition Engine ───

export interface ThreeLevelResult {
  /** Level 3 — Bulk packaging: KOLLI, KRT, BOX */
  bulk: { qty: number; unit: string } | null;
  /** Level 2 — Operational/inner: STK, BG, PCS, BOTTLE */
  operational: { qty: number; unit: string } | null;
  /** Level 1 — Measurement: kg, g, liter, ml, pcs */
  measurement: { qty: number; unit: string } | null;
  /** Whether the conversion chain was fully resolved */
  resolved: boolean;
}

/**
 * Validate a product's conversion setup completeness.
 * Returns issues found (empty array = valid setup).
 */
export function validateConversionSetup(
  conversions: PackConversionRow[],
  productBaseUnit: string | null
): string[] {
  const issues: string[] = [];

  if (!productBaseUnit || productBaseUnit.trim() === "") {
    issues.push("Base unit is not defined — set it in Product Manager");
  }

  if (conversions.length > 0) {
    const analysis = analyseConversionChain(conversions);
    // Check that the chain terminates at a known unit
    const chain = analysis.chain;
    if (chain.length > 0) {
      const terminal = chain[chain.length - 1].unit;
      if (!STANDARD_BASE_UNITS.has(terminal) && productBaseUnit && terminal !== productBaseUnit.toLowerCase()) {
        issues.push(`Conversion chain ends at "${terminal}" which is not a standard base unit`);
      }
    }
  }

  return issues;
}

/**
 * Analyse a product's conversion chain and identify 3 levels.
 *
 * The chain is ordered from top (bulk) to bottom (measurement).
 * Example chain: KOLLI → 10 STK → 0.5 kg
 *   Level 3 (bulk): KOLLI
 *   Level 2 (operational): STK
 *   Level 1 (measurement): kg
 *
 * If only 1 conversion exists (e.g. BOX → 10 kg):
 *   Level 3 (bulk): BOX
 *   Level 2 (operational): null
 *   Level 1 (measurement): kg
 *
 * If only 1 conversion and it goes to a non-measurement unit (e.g. KOLLI → 10 STK):
 *   Level 3 (bulk): KOLLI
 *   Level 2 (operational): STK
 *   Level 1 (measurement): null
 *
 * Returns the labels and multipliers for each level.
 */
export function analyseConversionChain(
  conversions: PackConversionRow[],
  supplierId?: string | null,
  referenceDate?: string | null
): {
  chain: Array<{ unit: string; cumulativeMultiplier: number }>;
  bulkUnit: string | null;
  operationalUnit: string | null;
  measurementUnit: string | null;
  /** Multiplier: 1 bulk = X operational */
  bulkToOperational: number | null;
  /** Multiplier: 1 operational = X measurement */
  operationalToMeasurement: number | null;
  /** Multiplier: 1 bulk = X measurement (direct, when no operational) */
  bulkToMeasurement: number | null;
} {
  if (conversions.length === 0) {
    return {
      chain: [],
      bulkUnit: null,
      operationalUnit: null,
      measurementUnit: null,
      bulkToOperational: null,
      operationalToMeasurement: null,
      bulkToMeasurement: null,
    };
  }

  const map = buildConversionMap(conversions, supplierId, referenceDate);

  // Find the top unit (a normalized_unit that is not a target of any other conversion)
  const allNormalized = new Set([...map.keys()]);
  const allTargets = new Set([...map.values()].map((v) => v.target));
  const topUnits = [...allNormalized].filter((u) => !allTargets.has(u));

  // --- PARALLEL CONVERSION DETECTION ---
  // When multiple units convert directly to the same base unit (e.g. KOLLI→10kg, PCS→1kg),
  // they form parallel branches, not a chain. We must synthesize the 3-level hierarchy.
  const parallelToSameBase = (() => {
    if (allNormalized.size < 2) return null;
    // Check if ALL conversions point to the same target (and it's a standard base unit)
    const targets = [...map.values()].map(v => v.target);
    const uniqueTargets = new Set(targets);
    if (uniqueTargets.size !== 1) return null;
    const commonTarget = targets[0];
    if (!STANDARD_BASE_UNITS.has(commonTarget)) return null;
    // All point to the same base — sort by multiplier descending (biggest = bulk)
    const entries = [...map.entries()]
      .map(([unit, { multiplier }]) => ({ unit, multiplier }))
      .sort((a, b) => b.multiplier - a.multiplier);
    if (entries.length < 2) return null;
    return { entries, commonTarget };
  })();

  if (parallelToSameBase) {
    const { entries, commonTarget } = parallelToSameBase;
    // Biggest multiplier = bulk, smallest = operational, common target = measurement
    const bulkEntry = entries[0];
    const opEntry = entries[entries.length - 1]; // smallest multiplier
    const bulkUnit = bulkEntry.unit.toUpperCase();
    const operationalUnit = opEntry.unit.toUpperCase();
    const measurementUnit = commonTarget;
    const bulkToOperational = bulkEntry.multiplier / opEntry.multiplier;
    const operationalToMeasurement = opEntry.multiplier;

    // Build a synthetic chain for decomposition: bulk → operational → measurement
    const chain = [
      { unit: bulkEntry.unit, cumulativeMultiplier: 1 },
      { unit: opEntry.unit, cumulativeMultiplier: bulkToOperational },
      { unit: commonTarget, cumulativeMultiplier: bulkEntry.multiplier },
    ];

    return {
      chain,
      bulkUnit,
      operationalUnit,
      measurementUnit,
      bulkToOperational,
      operationalToMeasurement,
      bulkToMeasurement: null,
    };
  }

  // --- STANDARD CHAIN WALKING (sequential conversions) ---
  const startUnit = topUnits[0] || [...allNormalized][0];
  if (!startUnit) {
    return {
      chain: [],
      bulkUnit: null,
      operationalUnit: null,
      measurementUnit: null,
      bulkToOperational: null,
      operationalToMeasurement: null,
      bulkToMeasurement: null,
    };
  }

  // Walk the chain
  const chain: Array<{ unit: string; cumulativeMultiplier: number }> = [];
  let current = startUnit;
  let cumMult = 1;
  const visited = new Set<string>();
  chain.push({ unit: current, cumulativeMultiplier: 1 });

  while (!STANDARD_BASE_UNITS.has(current) && visited.size < 10) {
    if (visited.has(current)) break;
    visited.add(current);
    const conv = map.get(current);
    if (!conv) break;
    cumMult *= conv.multiplier;
    current = conv.target;
    chain.push({ unit: current, cumulativeMultiplier: cumMult });
  }

  // Classify: last = measurement (if standard), first = bulk, middle = operational
  const lastStep = chain[chain.length - 1];
  const isMeasurementTerminal = STANDARD_BASE_UNITS.has(lastStep.unit);

  let bulkUnit: string | null = null;
  let operationalUnit: string | null = null;
  let measurementUnit: string | null = null;

  if (chain.length === 1) {
    if (isMeasurementTerminal) {
      measurementUnit = chain[0].unit;
    } else {
      operationalUnit = chain[0].unit;
    }
  } else if (chain.length === 2) {
    if (isMeasurementTerminal) {
      bulkUnit = chain[0].unit;
      measurementUnit = chain[1].unit;
    } else {
      bulkUnit = chain[0].unit;
      operationalUnit = chain[1].unit;
    }
  } else {
    bulkUnit = chain[0].unit;
    if (isMeasurementTerminal) {
      measurementUnit = lastStep.unit;
      operationalUnit = chain[chain.length - 2].unit;
    } else {
      operationalUnit = lastStep.unit;
    }
  }

  // Calculate inter-level multipliers
  let bulkToOperational: number | null = null;
  let operationalToMeasurement: number | null = null;
  let bulkToMeasurement: number | null = null;

  const findCum = (unit: string) => chain.find((s) => s.unit === unit)?.cumulativeMultiplier;

  if (bulkUnit && operationalUnit) {
    const bulkCum = findCum(bulkUnit) || 1;
    const opCum = findCum(operationalUnit);
    if (opCum) bulkToOperational = opCum / bulkCum;
  }
  if (operationalUnit && measurementUnit) {
    const opCum = findCum(operationalUnit);
    const measCum = findCum(measurementUnit);
    if (opCum && measCum) operationalToMeasurement = measCum / opCum;
  }
  if (bulkUnit && measurementUnit && !operationalUnit) {
    const bulkCum = findCum(bulkUnit) || 1;
    const measCum = findCum(measurementUnit);
    if (measCum) bulkToMeasurement = measCum / bulkCum;
  }

  return {
    chain,
    bulkUnit: bulkUnit ? bulkUnit.toUpperCase() : null,
    operationalUnit: operationalUnit ? operationalUnit.toUpperCase() : null,
    measurementUnit,
    bulkToOperational,
    operationalToMeasurement,
    bulkToMeasurement,
  };
}

/**
 * Decompose a quantity (in any unit) into all 3 levels as parallel equivalents.
 *
 * Example:
 *   Input: 7 KOLLI, chain: KOLLI →10 STK →0.5 kg
 *   Output: { bulk: 7 KOLLI, operational: 70 STK, measurement: 35 kg, resolved: true }
 *
 *   Input: 70 STK, same chain
 *   Output: { bulk: 7 KOLLI, operational: 70 STK, measurement: 35 kg, resolved: true }
 *
 *   Input: 5 BOX, chain: BOX →10 kg (no inner)
 *   Output: { bulk: 5 BOX, operational: null, measurement: 50 kg, resolved: true }
 */
export function decomposeToThreeLevels(
  inputQty: number,
  inputUnit: string,
  conversions: PackConversionRow[],
  supplierId?: string | null,
  referenceDate?: string | null
): ThreeLevelResult {
  const analysis = analyseConversionChain(conversions, supplierId, referenceDate);
  const { bulkUnit, operationalUnit, measurementUnit, bulkToOperational, operationalToMeasurement, bulkToMeasurement, chain } = analysis;

  if (chain.length === 0) {
    // No conversions — just classify the input unit
    const lu = inputUnit.toLowerCase();
    if (STANDARD_BASE_UNITS.has(lu)) {
      return { bulk: null, operational: null, measurement: { qty: inputQty, unit: lu }, resolved: true };
    }
    return { bulk: null, operational: { qty: inputQty, unit: inputUnit.toUpperCase() }, measurement: null, resolved: false };
  }

  // Find where the input unit sits in the chain
  const inputLower = inputUnit.toLowerCase();
  const chainStep = chain.find((s) => s.unit === inputLower);

  // Convert input to a known reference point in the chain
  let referenceQty: number;
  let referenceUnit: string;

  if (chainStep) {
    // Input is directly in the chain — use it
    referenceQty = inputQty;
    referenceUnit = inputLower;
  } else if (STANDARD_BASE_UNITS.has(inputLower) && measurementUnit && inputLower === measurementUnit) {
    // Input is the measurement unit
    referenceQty = inputQty;
    referenceUnit = inputLower;
  } else {
    // Try resolving via the conversion map (handles aliases)
    const resolved = resolveToBaseUnit(inputUnit, inputQty, conversions, supplierId, referenceDate);
    const resolvedStep = chain.find((s) => s.unit === resolved.unit);
    if (resolvedStep || STANDARD_BASE_UNITS.has(resolved.unit)) {
      referenceQty = resolved.qty;
      referenceUnit = resolved.unit;
    } else {
      // Can't resolve — return as-is
      return { bulk: null, operational: { qty: inputQty, unit: inputUnit.toUpperCase() }, measurement: null, resolved: false };
    }
  }

  // Now compute all levels from the reference point
  // Find the reference's cumulative multiplier
  const refStep = chain.find((s) => s.unit === referenceUnit);
  const refCum = refStep?.cumulativeMultiplier || 1;

  // Total in measurement terms (bottom of chain)
  const bottomStep = chain[chain.length - 1];
  const bottomCum = bottomStep.cumulativeMultiplier;
  const totalInBottom = referenceQty * (bottomCum / refCum);

  let bulkResult: { qty: number; unit: string } | null = null;
  let opResult: { qty: number; unit: string } | null = null;
  let measResult: { qty: number; unit: string } | null = null;

  // Compute each level by dividing totalInBottom by that level's cumulative multiplier
  if (bulkUnit) {
    const bulkStep = chain.find((s) => s.unit === bulkUnit.toLowerCase());
    if (bulkStep) {
      const bulkQty = totalInBottom / (bottomCum / bulkStep.cumulativeMultiplier);
      bulkResult = { qty: Number(bulkQty.toFixed(4)), unit: bulkUnit };
    }
  }
  if (operationalUnit) {
    const opStep = chain.find((s) => s.unit === operationalUnit.toLowerCase());
    if (opStep) {
      const opQty = totalInBottom / (bottomCum / opStep.cumulativeMultiplier);
      opResult = { qty: Number(opQty.toFixed(4)), unit: operationalUnit };
    }
  }
  if (measurementUnit && STANDARD_BASE_UNITS.has(measurementUnit)) {
    measResult = { qty: Number(totalInBottom.toFixed(4)), unit: measurementUnit };
  }

  return {
    bulk: bulkResult,
    operational: opResult,
    measurement: measResult,
    resolved: true,
  };
}
