/**
 * Backup file format: building, validating and the export reminder.
 *
 * Backups contain diary entries, water, weights and settings. API keys are
 * stored separately and are never part of a backup.
 */

import * as dates from './dates.js';
import * as nutrition from './nutrition.js';

/** Identifies files made by this app. */
export const APP_ID = 'macros-tracker';

/** Current backup format version. */
export const FORMAT_VERSION = 1;

/** Days without an export before the app reminds the user. */
export const REMINDER_DAYS = 14;

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
const MAX_RECORDS = 200_000;
const MAX_AMOUNT = 100_000;
// Belt and braces: drop anything that looks like a credential.
const SECRET_KEY_RE = /key|token|secret|password/i;

/** A backup file that can't be restored. */
export class BackupError extends Error {
  /**
   * Create a backup error.
   *
   * @param message - A user-facing reason.
   */
  constructor(message) {
    super(message);
    this.name = 'BackupError';
  }
}

function stripSecrets(value) {
  if (Array.isArray(value)) return value.map(stripSecrets);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (!SECRET_KEY_RE.test(k)) out[k] = stripSecrets(v);
    }
    return out;
  }
  return value;
}

/**
 * Build a backup object from the stores' contents.
 *
 * @param data - `{ entries, water, weights, meta }` arrays.
 * @param now - Export time.
 * @returns The backup, ready for JSON.stringify.
 */
export function makeBackup(data, now = new Date()) {
  return {
    app: APP_ID,
    version: FORMAT_VERSION,
    exportedAt: now.toISOString(),
    data: {
      entries: data.entries ?? [],
      water: data.water ?? [],
      weights: data.weights ?? [],
      meta: (data.meta ?? [])
        .filter((row) => !SECRET_KEY_RE.test(row.key))
        .map((row) => ({ key: row.key, value: stripSecrets(row.value) })),
    },
  };
}

/**
 * Name a backup file by its local date.
 *
 * @param now - Export time.
 * @returns E.g. "macros-backup-2026-12-30.json".
 */
export function backupFileName(now = new Date()) {
  return `macros-backup-${dates.toKey(now)}.json`;
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isPos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 100;
const isTime = (v) => typeof v === 'number' && Number.isFinite(v);

function validNutrients(n) {
  if (!isObj(n)) return false;
  return nutrition.NUTRIENTS.every(
    (k) =>
      n[k] === null ||
      (typeof n[k] === 'number' && Number.isFinite(n[k]) && n[k] >= 0),
  );
}

function checkEntry(e) {
  if (!isObj(e)) return 'is not an object';
  if (!isId(e.id)) return 'has no id';
  if (!dates.isValidKey(e.date)) return 'has an invalid date';
  if (!MEALS.includes(e.meal)) return 'has an unknown meal';
  if (typeof e.name !== 'string' || !e.name.trim()) return 'has no name';
  const f = e.food;
  if (!isObj(f) || !['100g', 'serving'].includes(f.basis)) {
    return 'has an invalid food';
  }
  if (!validNutrients(f.values)) return 'has invalid nutrient values';
  if (f.servingGrams !== null && !isPos(f.servingGrams)) {
    return 'has an invalid serving size';
  }
  const a = e.amount;
  const unitOk = ['g', 'serving'].includes(a?.unit);
  if (!isObj(a) || !isPos(a.value) || a.value > MAX_AMOUNT || !unitOk) {
    return 'has an invalid amount';
  }
  if (!validNutrients(e.nutrients)) return 'has invalid totals';
  if (!isTime(e.createdAt)) return 'has no timestamp';
  return null;
}

function checkWater(w) {
  if (!isObj(w) || !isId(w.id)) return 'has no id';
  if (!dates.isValidKey(w.date)) return 'has an invalid date';
  if (!isPos(w.ml) || w.ml > 20_000) return 'has an invalid amount';
  if (!isTime(w.createdAt)) return 'has no timestamp';
  return null;
}

function checkWeight(w) {
  if (!isObj(w) || !isId(w.id)) return 'has no id';
  if (!dates.isValidKey(w.date)) return 'has an invalid date';
  if (!isPos(w.kg) || w.kg > 700) return 'has an invalid weight';
  if (!isTime(w.createdAt)) return 'has no timestamp';
  return null;
}

function checkList(list, label, check) {
  if (!Array.isArray(list)) {
    throw new BackupError(`The backup's ${label} list is missing.`);
  }
  if (list.length > MAX_RECORDS) {
    throw new BackupError(`The backup has too many ${label} records.`);
  }
  const ids = new Set();
  list.forEach((row, i) => {
    const problem = check(row);
    if (problem) {
      throw new BackupError(`${label} record ${i + 1} ${problem}.`);
    }
    if (row.id !== undefined) {
      if (ids.has(row.id)) {
        throw new BackupError(`${label} record ${i + 1} repeats an id.`);
      }
      ids.add(row.id);
    }
  });
}

/**
 * Parse and validate backup file text.
 *
 * Nothing is written; the caller confirms with the user, then restores.
 *
 * @param text - The file contents.
 * @returns `{ exportedAt, data, counts }` where data holds the store arrays.
 * @throws BackupError describing the first problem found.
 */
export function parseBackup(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new BackupError("This file isn't valid JSON.");
  }
  if (!isObj(obj) || obj.app !== APP_ID) {
    throw new BackupError("This file isn't a backup from this app.");
  }
  if (!Number.isInteger(obj.version) || obj.version < 1) {
    throw new BackupError('This backup has an unknown format version.');
  }
  if (obj.version > FORMAT_VERSION) {
    throw new BackupError(
      'This backup was made by a newer version of the app. Update the app ' +
        'and try again.',
    );
  }
  if (!isObj(obj.data)) throw new BackupError('The backup has no data.');
  const { entries, water, weights, meta } = obj.data;
  checkList(entries, 'Food', checkEntry);
  checkList(water, 'Water', checkWater);
  checkList(weights, 'Weight', checkWeight);
  if (!Array.isArray(meta) || meta.some((m) => !isObj(m) || !isId(m.key))) {
    throw new BackupError("The backup's settings are invalid.");
  }
  const exportedAt = Date.parse(obj.exportedAt);
  return {
    exportedAt: Number.isFinite(exportedAt) ? new Date(exportedAt) : null,
    data: {
      entries,
      water,
      weights,
      meta: meta.filter((m) => !SECRET_KEY_RE.test(m.key)),
    },
    counts: {
      entries: entries.length,
      water: water.length,
      weights: weights.length,
      days: new Set(entries.map((e) => e.date)).size,
    },
  };
}

/**
 * Decide whether to remind the user to export a backup.
 *
 * @param state - `{ lastExport, firstUse, hasData, now }`; times in ms.
 * @returns True when there is data and no export in REMINDER_DAYS days
 *     (counting from first use if never exported).
 */
export function needsBackupReminder({ lastExport, firstUse, hasData, now }) {
  if (!hasData) return false;
  const since = lastExport ?? firstUse;
  if (!since) return false;
  return now - since >= REMINDER_DAYS * 86_400_000;
}
