/** Open Food Facts barcode lookup. No API key needed. */

import * as errors from './errors.js';
import * as nutrition from '../lib/nutrition.js';

const SERVICE = 'Open Food Facts';
const FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'generic_name',
  'brands',
  'nutriments',
  'serving_size',
  'serving_quantity',
  'serving_quantity_unit',
].join(',');

/**
 * Normalise a scanned or typed barcode to digits only.
 *
 * @param text - The raw barcode.
 * @returns Digits, or null if it isn't a plausible food barcode.
 */
export function cleanBarcode(text) {
  const digits = String(text ?? '').replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 14 ? digits : null;
}

/**
 * Read an energy value in kcal from Open Food Facts nutriments.
 *
 * Prefers the explicit kcal field, then kJ, then the generic `energy`
 * field, which Open Food Facts stores in kJ.
 *
 * @param n - The `nutriments` object.
 * @param suffix - '_100g' or '_serving'.
 * @returns Kilocalories, or null if unknown.
 */
export function offEnergyKcal(n, suffix) {
  const kcal = nutrition.toNutrientValue(n[`energy-kcal${suffix}`]);
  if (kcal !== null) return kcal;
  const kj = nutrition.toNutrientValue(n[`energy-kj${suffix}`]);
  if (kj !== null) return nutrition.energyToKcal(kj, 'kJ');
  const generic = nutrition.toNutrientValue(n[`energy${suffix}`]);
  if (generic !== null) return nutrition.energyToKcal(generic, 'kJ');
  return null;
}

function nutrientsFrom(n, suffix) {
  const out = nutrition.makeNutrients({
    calories: offEnergyKcal(n, suffix),
    protein: n[`proteins${suffix}`],
    carbs: n[`carbohydrates${suffix}`],
    fat: n[`fat${suffix}`],
  });
  return nutrition.NUTRIENTS.some((k) => out[k] !== null) ? out : null;
}

/**
 * Convert an Open Food Facts product into draft item fields.
 *
 * Liquids are listed per 100 ml; the app treats 1 ml as about 1 g.
 *
 * @param product - The `product` object from the API.
 * @param barcode - The barcode looked up.
 * @returns `{ name, brand, food, barcode, hasNutrition }`.
 */
export function parseProduct(product, barcode) {
  const n = product.nutriments ?? {};
  const per100g = nutrientsFrom(n, '_100g');
  const perServing = nutrientsFrom(n, '_serving');
  const qty = nutrition.toNutrientValue(product.serving_quantity);
  const unit = String(product.serving_quantity_unit ?? 'g').toLowerCase();
  const servingGrams = qty && (unit === 'g' || unit === 'ml') ? qty : null;
  const name =
    product.product_name ||
    product.product_name_en ||
    product.generic_name ||
    `Product ${barcode}`;
  const brand = product.brands
    ? String(product.brands).split(',')[0].trim()
    : null;
  return {
    name: String(name).trim(),
    brand,
    barcode,
    hasNutrition: Boolean(per100g || perServing),
    food: nutrition.makeFood({
      per100g,
      perServing,
      servingGrams,
      servingLabel: product.serving_size || null,
    }),
  };
}

/**
 * Look up a barcode.
 *
 * @param barcode - Digits only.
 * @returns Parsed product fields, or null if the product isn't listed.
 * @throws ApiError on network or service failure.
 */
export async function lookupBarcode(barcode) {
  const url =
    `https://world.openfoodfacts.org/api/v2/product/` +
    `${encodeURIComponent(barcode)}.json?fields=${FIELDS}`;
  let body;
  try {
    body = await errors.fetchJson(url, { service: SERVICE });
  } catch (err) {
    if (err instanceof errors.ApiError && err.kind === 'not-found') {
      return null;
    }
    throw err;
  }
  if (body.status !== 1 || !body.product) return null;
  return parseProduct(body.product, barcode);
}
