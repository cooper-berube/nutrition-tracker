/**
 * Nutrition math: food bases, amount scaling, energy units and totals.
 *
 * A food is stored on a single basis, either per 100 g or per serving, with
 * an optional serving weight that lets amounts convert between grams and
 * servings. Any nutrient value may be `null`, meaning unknown. Unknown values
 * stay unknown through every calculation and are never treated as zero.
 */

/** Nutrient fields tracked by the app, in display order. */
export const NUTRIENTS = ['calories', 'protein', 'carbs', 'fat'];

const DECIMAL_RE = /^\d+(\.\d+)?$|^\.\d+$/;

/** Kilojoules per kilocalorie (thermochemical calorie). */
export const KJ_PER_KCAL = 4.184;

/**
 * Coerce a value to a non-negative finite number, or null when unknown.
 *
 * @param value - A number, numeric string, or anything else.
 * @returns The number, or null if the value is missing or invalid.
 */
export function toNutrientValue(value) {
  let n;
  if (typeof value === 'number') {
    n = value;
  } else if (typeof value === 'string' && DECIMAL_RE.test(value.trim())) {
    n = Number(value.trim());
  } else {
    // Booleans, arrays, blanks and odd strings like "0x10" are unknown;
    // Number() would quietly turn several of them into 0.
    return null;
  }
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/**
 * Build a nutrient record, keeping only known non-negative values.
 *
 * @param source - An object with any of the NUTRIENTS keys.
 * @returns A record with every NUTRIENTS key, each a number or null.
 */
export function makeNutrients(source = {}) {
  const out = {};
  for (const key of NUTRIENTS) out[key] = toNutrientValue(source?.[key]);
  return out;
}

/**
 * Convert an energy value to kilocalories.
 *
 * @param value - The energy amount.
 * @param unit - 'kcal' or 'kJ' (case-insensitive).
 * @returns Kilocalories, or null if the value is unknown.
 * @throws RangeError if the unit is not recognised.
 */
export function energyToKcal(value, unit) {
  const n = toNutrientValue(value);
  const u = String(unit ?? '').trim().toLowerCase();
  if (u !== 'kcal' && u !== 'kj') {
    throw new RangeError(`Unknown energy unit: ${unit}`);
  }
  if (n === null) return null;
  return u === 'kj' ? n / KJ_PER_KCAL : n;
}

/**
 * Multiply every known nutrient by a factor.
 *
 * @param nutrients - A nutrient record.
 * @param factor - A non-negative finite multiplier.
 * @returns A new record; unknown values stay null.
 */
export function scaleNutrients(nutrients, factor) {
  const out = {};
  for (const key of NUTRIENTS) {
    const v = nutrients?.[key];
    out[key] = v === null || v === undefined ? null : v * factor;
  }
  return out;
}

/**
 * Create a canonical food from per-100 g and/or per-serving data.
 *
 * Per-100 g data is preferred when it includes calories, because label
 * per-serving values are often rounded. Otherwise per-serving data is used.
 *
 * @param input - Food data.
 * @param input.per100g - Nutrients per 100 g, if known.
 * @param input.perServing - Nutrients per serving, if known.
 * @param input.servingGrams - Grams in one serving, if known.
 * @param input.servingLabel - Human label for one serving, e.g. "1 cup".
 * @returns A food with `basis`, `values`, `servingGrams` and `servingLabel`.
 */
export function makeFood({
  per100g = null,
  perServing = null,
  servingGrams = null,
  servingLabel = null,
} = {}) {
  const grams = toNutrientValue(servingGrams);
  const serving = grams && grams > 0 ? grams : null;
  const p100 = per100g ? makeNutrients(per100g) : null;
  const pServ = perServing ? makeNutrients(perServing) : null;
  const label = servingLabel ? String(servingLabel) : null;

  const hasAny = (n) => n && NUTRIENTS.some((k) => n[k] !== null);
  let basis;
  let values;
  if (p100 && (p100.calories !== null || !hasAny(pServ))) {
    basis = '100g';
    values = p100;
  } else if (pServ) {
    basis = 'serving';
    values = pServ;
  } else {
    basis = 'serving';
    values = makeNutrients();
  }
  // Fill gaps in the chosen basis from the other one when it can convert.
  const other = basis === '100g' ? pServ : p100;
  if (other && serving) {
    const factor = basis === '100g' ? 100 / serving : serving / 100;
    for (const key of NUTRIENTS) {
      if (values[key] === null && other[key] !== null) {
        values[key] = other[key] * factor;
      }
    }
  }
  return { basis, values, servingGrams: serving, servingLabel: label };
}

/**
 * List the amount units a food supports.
 *
 * @param food - A canonical food.
 * @returns Units, the basis unit first: 'g' and/or 'serving'.
 */
export function unitsFor(food) {
  if (food.basis === '100g') {
    return food.servingGrams ? ['g', 'serving'] : ['g'];
  }
  return food.servingGrams ? ['serving', 'g'] : ['serving'];
}

/**
 * Find the multiplier from the food's basis values to an amount.
 *
 * @param food - A canonical food.
 * @param amount - `{ value, unit }` with unit 'g' or 'serving'.
 * @returns The factor, or null if the amount is invalid or cannot convert.
 */
export function factorFor(food, amount) {
  const value = toNutrientValue(amount?.value);
  if (value === null) return null;
  const sg = food.servingGrams;
  if (food.basis === '100g') {
    if (amount.unit === 'g') return value / 100;
    if (amount.unit === 'serving' && sg) return (value * sg) / 100;
    return null;
  }
  if (amount.unit === 'serving') return value;
  if (amount.unit === 'g' && sg) return value / sg;
  return null;
}

/**
 * Calculate nutrients for an amount of a food.
 *
 * @param food - A canonical food.
 * @param amount - `{ value, unit }`.
 * @returns A nutrient record; all null if the amount cannot be converted.
 */
export function nutrientsFor(food, amount) {
  const factor = factorFor(food, amount);
  if (factor === null) return makeNutrients();
  return scaleNutrients(food.values, factor);
}

/**
 * Return the weight of an amount in grams, when it can be known.
 *
 * @param food - A canonical food.
 * @param amount - `{ value, unit }`.
 * @returns Grams, or null.
 */
export function gramsFor(food, amount) {
  const value = toNutrientValue(amount?.value);
  if (value === null) return null;
  if (amount.unit === 'g') return value;
  return food.servingGrams ? value * food.servingGrams : null;
}

/**
 * Express an amount in another unit, keeping the same quantity of food.
 *
 * @param food - A canonical food.
 * @param amount - `{ value, unit }`.
 * @param unit - The target unit.
 * @returns The converted amount. If the quantity cannot convert, a default
 *     of 100 g or 1 serving.
 */
export function convertAmount(food, amount, unit) {
  if (amount.unit === unit) return { ...amount };
  const sg = food.servingGrams;
  const value = toNutrientValue(amount.value);
  if (sg && value !== null) {
    // Not rounded: rounding here would change the totals just by toggling
    // the unit. Inputs round for display only.
    return { value: unit === 'g' ? value * sg : value / sg, unit };
  }
  return { value: unit === 'g' ? 100 : 1, unit };
}

/**
 * Choose the stepper increment for an amount.
 *
 * @param amount - `{ value, unit }`.
 * @returns Grams: 5 below 50 g, 10 below 300 g, else 25. Servings: 0.25
 *     at or below 1 serving, else 0.5.
 */
export function stepSize(amount) {
  const v = toNutrientValue(amount.value) ?? 0;
  if (amount.unit === 'g') return v < 50 ? 5 : v < 300 ? 10 : 25;
  return v <= 1 ? 0.25 : 0.5;
}

/**
 * Step an amount up or down, snapping to the step grid.
 *
 * 147 g steps up to 150 g, not 157 g. Never steps to zero or below.
 *
 * @param amount - `{ value, unit }`.
 * @param direction - 1 for up, -1 for down.
 * @returns The new amount, or the same amount if it can't go lower.
 */
export function stepAmount(amount, direction) {
  const eps = 1e-9;
  const v = toNutrientValue(amount.value) ?? 0;
  // Going down uses the step of the band just below, so 300 g -> 290 g.
  const step = stepSize(
    direction > 0 ? amount : { ...amount, value: Math.max(0, v - eps) },
  );
  const next =
    direction > 0
      ? Math.floor(v / step + eps) * step + step
      : Math.ceil(v / step - eps) * step - step;
  const value = roundTo(next, 4);
  if (value <= 0) return amount;
  return { ...amount, value };
}

/**
 * Return a copy of a food changed so one nutrient has a value at an amount.
 *
 * This lets a user correct the calories they actually ate; the food's basis
 * value is solved from the amount so later amount changes still rescale.
 *
 * @param food - A canonical food.
 * @param amount - The amount the value applies to.
 * @param key - One of NUTRIENTS.
 * @param value - The new value, or null for unknown.
 * @returns A new food, or the same food if the amount cannot be converted.
 */
export function withNutrientAt(food, amount, key, value) {
  if (!NUTRIENTS.includes(key)) throw new RangeError(`Unknown: ${key}`);
  const v = toNutrientValue(value);
  const values = { ...food.values };
  if (v === null) {
    values[key] = null;
    return { ...food, values };
  }
  const factor = factorFor(food, amount);
  if (!factor) return food;
  values[key] = v / factor;
  return { ...food, values };
}

/**
 * Return a copy of a food with a new serving weight.
 *
 * @param food - A canonical food.
 * @param grams - Grams in one serving, or null to clear.
 * @returns A new food.
 */
export function withServingGrams(food, grams) {
  const g = toNutrientValue(grams);
  return { ...food, servingGrams: g && g > 0 ? g : null };
}

/**
 * Sum nutrient records, counting how many records lack each value.
 *
 * @param records - Nutrient records.
 * @returns `{ totals, unknown }`: totals of known values, and per-nutrient
 *     counts of records whose value is unknown.
 */
export function sumNutrients(records) {
  const totals = {};
  const unknown = {};
  for (const key of NUTRIENTS) {
    totals[key] = 0;
    unknown[key] = 0;
  }
  for (const r of records) {
    for (const key of NUTRIENTS) {
      const v = r?.[key];
      if (v === null || v === undefined) unknown[key] += 1;
      else totals[key] += v;
    }
  }
  return { totals, unknown };
}

/**
 * Round a number to a number of decimal places.
 *
 * @param value - The number, or null.
 * @param digits - Decimal places.
 * @returns The rounded number, or null.
 */
export function roundTo(value, digits = 0) {
  if (value === null || value === undefined) return null;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/**
 * Round every known nutrient to one decimal place for storage.
 *
 * @param nutrients - A nutrient record.
 * @returns A new record.
 */
export function roundNutrients(nutrients) {
  const out = {};
  for (const key of NUTRIENTS) out[key] = roundTo(nutrients?.[key], 1);
  return out;
}
