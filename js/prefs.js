/** Typed access to user settings and goals stored in the meta store. */

import * as db from './db.js';

/** Default settings for a new install. */
export const DEFAULT_SETTINGS = {
  weightUnit: 'lb',
  waterUnit: 'oz',
  geminiModel: 'gemini-3.5-flash-lite',
};

/** Default goals: all unset until the user chooses. */
export const DEFAULT_GOALS = {
  calories: null,
  protein: null,
  carbs: null,
  fat: null,
  waterMl: null,
};

/**
 * Load settings, filling in defaults.
 *
 * @returns The settings object.
 */
export async function getSettings() {
  const stored = await db.getMeta('settings', {});
  return { ...DEFAULT_SETTINGS, ...stored };
}

/**
 * Merge changes into the stored settings.
 *
 * @param changes - Settings to update.
 * @returns The updated settings.
 */
export async function updateSettings(changes) {
  const next = { ...(await getSettings()), ...changes };
  await db.setMeta('settings', next);
  return next;
}

/**
 * Load daily goals, filling in defaults.
 *
 * @returns The goals object.
 */
export async function getGoals() {
  const stored = await db.getMeta('goals', {});
  return { ...DEFAULT_GOALS, ...stored };
}

/**
 * Merge changes into the stored goals.
 *
 * @param changes - Goals to update.
 * @returns The updated goals.
 */
export async function updateGoals(changes) {
  const next = { ...(await getGoals()), ...changes };
  await db.setMeta('goals', next);
  return next;
}
