/** Unit conversions for body weight, height and water. */

/** Kilograms per pound (exact, by definition). */
export const KG_PER_LB = 0.45359237;

/** Millilitres per US fluid ounce (exact, by definition). */
export const ML_PER_FL_OZ = 29.5735295625;

/** Centimetres per inch (exact, by definition). */
export const CM_PER_IN = 2.54;

/**
 * Convert pounds to kilograms.
 *
 * @param lb - Pounds.
 * @returns Kilograms.
 */
export function lbToKg(lb) {
  return lb * KG_PER_LB;
}

/**
 * Convert kilograms to pounds.
 *
 * @param kg - Kilograms.
 * @returns Pounds.
 */
export function kgToLb(kg) {
  return kg / KG_PER_LB;
}

/**
 * Convert a weight in the given unit to kilograms.
 *
 * @param value - The weight.
 * @param unit - 'kg' or 'lb'.
 * @returns Kilograms.
 * @throws RangeError for an unknown unit.
 */
export function toKg(value, unit) {
  if (unit === 'kg') return value;
  if (unit === 'lb') return lbToKg(value);
  throw new RangeError(`Unknown weight unit: ${unit}`);
}

/**
 * Convert kilograms to the given unit.
 *
 * @param kg - Kilograms.
 * @param unit - 'kg' or 'lb'.
 * @returns The weight in that unit.
 * @throws RangeError for an unknown unit.
 */
export function fromKg(kg, unit) {
  if (unit === 'kg') return kg;
  if (unit === 'lb') return kgToLb(kg);
  throw new RangeError(`Unknown weight unit: ${unit}`);
}

/**
 * Convert feet and inches to centimetres.
 *
 * @param feet - Whole or fractional feet.
 * @param inches - Additional inches.
 * @returns Centimetres.
 */
export function ftInToCm(feet, inches = 0) {
  return (feet * 12 + inches) * CM_PER_IN;
}

/**
 * Convert centimetres to whole feet and remaining inches.
 *
 * @param cm - Centimetres.
 * @returns `{ feet, inches }`, inches rounded to one decimal.
 */
export function cmToFtIn(cm) {
  const totalIn = cm / CM_PER_IN;
  let feet = Math.floor(totalIn / 12);
  let inches = Math.round((totalIn - feet * 12) * 10) / 10;
  if (inches >= 12) {
    feet += 1;
    inches -= 12;
  }
  return { feet, inches };
}

/**
 * Convert a water volume to millilitres.
 *
 * @param value - The volume.
 * @param unit - 'ml' or 'oz' (US fluid ounces).
 * @returns Millilitres.
 * @throws RangeError for an unknown unit.
 */
export function toMl(value, unit) {
  if (unit === 'ml') return value;
  if (unit === 'oz') return value * ML_PER_FL_OZ;
  throw new RangeError(`Unknown volume unit: ${unit}`);
}

/**
 * Convert millilitres to the given unit.
 *
 * @param ml - Millilitres.
 * @param unit - 'ml' or 'oz'.
 * @returns The volume in that unit.
 * @throws RangeError for an unknown unit.
 */
export function fromMl(ml, unit) {
  if (unit === 'ml') return ml;
  if (unit === 'oz') return ml / ML_PER_FL_OZ;
  throw new RangeError(`Unknown volume unit: ${unit}`);
}
