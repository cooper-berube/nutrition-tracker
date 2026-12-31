/** USDA FoodData Central food search. */

import * as errors from './errors.js';
import * as nutrition from '../lib/nutrition.js';

const SERVICE = 'USDA FoodData Central';
const ENDPOINT = 'https://api.nal.usda.gov/fdc/v1/foods/search';

/** Data types searched by each filter. */
export const DATA_TYPES = {
  generic: ['Foundation', 'SR Legacy', 'Survey (FNDDS)'],
  branded: ['Branded'],
};

// Nutrient IDs. Foundation foods often lack 1008 and give Atwater energy.
const ID = {
  protein: 1003,
  fat: 1004,
  carbs: 1005,
  kcal: 1008,
  kj: 1062,
  atwaterGeneral: 2047,
  atwaterSpecific: 2048,
};

function nutrientValue(list, id) {
  const hit = list.find((x) => (x.nutrientId ?? x.nutrient?.id) === id);
  if (!hit) return { value: null, unit: null };
  return {
    value: nutrition.toNutrientValue(hit.value ?? hit.amount),
    unit: hit.unitName ?? hit.nutrient?.unitName ?? null,
  };
}

/**
 * Read calories from a FoodData Central nutrient list.
 *
 * @param list - `foodNutrients` from a search result.
 * @returns Kilocalories, or null if unknown.
 */
export function usdaEnergyKcal(list) {
  for (const id of [ID.kcal, ID.atwaterSpecific, ID.atwaterGeneral, ID.kj]) {
    const { value, unit } = nutrientValue(list, id);
    if (value === null) continue;
    const u = String(unit ?? (id === ID.kj ? 'kJ' : 'kcal')).toLowerCase();
    return nutrition.energyToKcal(value, u === 'kj' ? 'kJ' : 'kcal');
  }
  return null;
}

/**
 * Convert one search result into draft item fields.
 *
 * Search results give nutrients per 100 g (or 100 ml for liquids, which
 * the app treats as about 100 g).
 *
 * @param food - One entry from the `foods` array.
 * @returns `{ name, brand, food, fdcId, dataType }`.
 */
export function parseFood(food) {
  const list = food.foodNutrients ?? [];
  const per100g = nutrition.makeNutrients({
    calories: usdaEnergyKcal(list),
    protein: nutrientValue(list, ID.protein).value,
    carbs: nutrientValue(list, ID.carbs).value,
    fat: nutrientValue(list, ID.fat).value,
  });
  const unit = String(food.servingSizeUnit ?? '').toLowerCase();
  const isMass = ['g', 'grm', 'ml', 'mlt'].includes(unit);
  const servingGrams = isMass
    ? nutrition.toNutrientValue(food.servingSize)
    : null;
  return {
    name: titleCase(String(food.description ?? 'Food').trim()),
    brand: food.brandName || food.brandOwner || null,
    fdcId: food.fdcId ?? null,
    dataType: food.dataType ?? null,
    food: nutrition.makeFood({
      per100g,
      servingGrams,
      servingLabel: food.householdServingFullText || null,
    }),
  };
}

/**
 * Turn an ALL-CAPS branded description into title case; leave others.
 *
 * @param text - The description.
 * @returns The display name.
 */
export function titleCase(text) {
  if (text !== text.toUpperCase()) return text;
  return text.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

/**
 * Search FoodData Central.
 *
 * The key goes in the `api_key` query parameter because the API's CORS
 * policy does not allow the X-Api-Key header from browsers. The URL is
 * never logged or shown.
 *
 * @param query - Search text.
 * @param apiKey - The user's FoodData Central key.
 * @param filter - 'generic' or 'branded'.
 * @returns Parsed results.
 * @throws ApiError on a missing key, network or service failure.
 */
export async function searchFoods(query, apiKey, filter = 'generic') {
  if (!apiKey) {
    throw new errors.ApiError(
      'missing-key',
      'Add your USDA FoodData Central API key in Settings to search foods.',
      { service: SERVICE },
    );
  }
  const params = new URLSearchParams({
    query,
    pageSize: '25',
    dataType: DATA_TYPES[filter].join(','),
    api_key: apiKey,
  });
  const body = await errors.fetchJson(`${ENDPOINT}?${params}`, {
    service: SERVICE,
    statusMessages: {
      400: {
        kind: 'bad-response',
        message:
          "USDA couldn't run that search. Try again in a moment, or use " +
          'different words.',
      },
    },
  });
  if (!Array.isArray(body.foods)) {
    throw new errors.ApiError(
      'bad-response',
      'USDA sent a response the app could not read.',
      { service: SERVICE },
    );
  }
  return body.foods.map(parseFood);
}
