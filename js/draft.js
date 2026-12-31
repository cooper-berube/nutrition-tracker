/**
 * The pending set of food items shown on the review screen.
 *
 * Every logging method builds a draft and opens the review screen; nothing
 * is written to the diary until the user confirms there.
 */

import * as nutrition from './lib/nutrition.js';

let current = null;
let pendingPhoto = null;

/** Display names for entry sources. */
export const SOURCE_LABELS = {
  manual: 'Manual entry',
  usda: 'USDA FoodData Central',
  off: 'Open Food Facts',
  'ai-photo': 'AI photo estimate',
  'ai-text': 'AI description estimate',
};

/** Meal keys in display order, with labels. */
export const MEALS = [
  ['breakfast', 'Breakfast'],
  ['lunch', 'Lunch'],
  ['dinner', 'Dinner'],
  ['snack', 'Snacks'],
];

/**
 * Guess the meal from the time of day.
 *
 * @param now - The current time.
 * @returns A meal key.
 */
export function mealForTime(now = new Date()) {
  const h = now.getHours();
  if (h >= 4 && h < 11) return 'breakfast';
  if (h >= 11 && h < 16) return 'lunch';
  if (h >= 16 && h < 21) return 'dinner';
  return 'snack';
}

/**
 * Check whether a value is a meal key.
 *
 * @param meal - The value.
 * @returns True if valid.
 */
export function isMeal(meal) {
  return MEALS.some(([key]) => key === meal);
}

/**
 * Create a draft item.
 *
 * @param fields - Item fields; `food` should come from makeFood.
 * @returns The item.
 */
export function makeItem({
  name = '',
  brand = null,
  food = nutrition.makeFood(),
  amount = null,
  source = 'manual',
  estimate = false,
  confidence = null,
  barcode = null,
  fdcId = null,
} = {}) {
  const unit = nutrition.unitsFor(food)[0];
  return {
    key: crypto.randomUUID(),
    name,
    brand,
    food,
    amount: amount ?? { value: unit === 'g' ? 100 : 1, unit },
    source,
    estimate,
    confidence,
    barcode,
    fdcId,
  };
}

/**
 * Start a new draft and make it current.
 *
 * @param fields - `{ date, meal, items, mode, entry, photo }`. Mode 'edit'
 *     edits an existing entry; photo is a resized meal photo to show.
 * @returns The draft.
 */
export function setDraft({
  date,
  meal,
  items,
  mode = 'new',
  entry = null,
  photo = null,
}) {
  current = { date, meal, items, mode, entry, photo };
  return current;
}

/**
 * Hold a resized photo for the AI screen to analyse.
 *
 * @param photo - From image.resizeToJpeg, or null to clear.
 */
export function setPendingPhoto(photo) {
  pendingPhoto = photo;
}

/**
 * Return the photo waiting to be analysed.
 *
 * @returns The photo, or null.
 */
export function getPendingPhoto() {
  return pendingPhoto;
}

/**
 * Return the current draft.
 *
 * @returns The draft, or null.
 */
export function getDraft() {
  return current;
}

/** Discard the current draft. */
export function clearDraft() {
  current = null;
}
