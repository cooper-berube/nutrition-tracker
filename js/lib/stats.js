/** Aggregations for the Trends charts and the water tracker. */

import * as nutrition from './nutrition.js';

/**
 * Total each day's diary entries.
 *
 * A day with no entries has null totals (no data), not zero. A nutrient
 * that is unknown for every entry of a day is null too, so it can't pull
 * averages toward zero or draw as an empty bar.
 *
 * @param entries - Diary entries with `date` and `nutrients`.
 * @param keys - Date keys to report, in order.
 * @returns One `{ date, count, totals, unknown }` per key; totals are
 *     null when the day has no entries.
 */
export function dailyTotals(entries, keys) {
  const byDate = new Map(keys.map((k) => [k, []]));
  for (const e of entries) byDate.get(e.date)?.push(e.nutrients);
  return keys.map((date) => {
    const list = byDate.get(date);
    if (list.length === 0) {
      return { date, count: 0, totals: null, unknown: null };
    }
    const { totals, unknown } = nutrition.sumNutrients(list);
    for (const key of Object.keys(totals)) {
      if (unknown[key] === list.length) totals[key] = null;
    }
    return { date, count: list.length, totals, unknown };
  });
}

/**
 * Pick the most recent weight logged on each day.
 *
 * @param weights - Records with `date`, `kg` and `createdAt`.
 * @param keys - Date keys to report, in order.
 * @returns Kilograms per key, or null for days with no weigh-in.
 */
export function weightPerDay(weights, keys) {
  const latest = new Map();
  for (const w of weights) {
    const prev = latest.get(w.date);
    if (!prev || w.createdAt > prev.createdAt) latest.set(w.date, w);
  }
  return keys.map((k) => latest.get(k)?.kg ?? null);
}

/**
 * Average the non-null values.
 *
 * @param values - Numbers or nulls.
 * @returns The mean, or null if there are no values.
 */
export function mean(values) {
  const known = values.filter((v) => v !== null && v !== undefined);
  if (known.length === 0) return null;
  return known.reduce((a, b) => a + b, 0) / known.length;
}

/**
 * Sum water records for one day.
 *
 * @param records - Water records with `ml`.
 * @returns Total millilitres.
 */
export function totalWater(records) {
  return records.reduce((sum, r) => sum + (r.ml > 0 ? r.ml : 0), 0);
}

function niceStep(rough) {
  const pow = 10 ** Math.floor(Math.log10(rough));
  const f = rough / pow;
  // Round to the nearest nice step; the bounds below absorb the overshoot.
  const nice = f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10;
  return nice * pow;
}

/**
 * Choose round axis ticks covering a range.
 *
 * @param min - Smallest data value.
 * @param max - Largest data value.
 * @param count - Approximate number of intervals.
 * @returns `{ min, max, step, ticks }` with round bounds.
 */
export function niceScale(min, max, count = 4) {
  let lo = min;
  let hi = max;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = 0;
    hi = 1;
  }
  if (lo === hi) {
    const pad = Math.abs(lo) * 0.05 || 1;
    lo -= pad;
    hi += pad;
  }
  const step = niceStep((hi - lo) / count);
  const nmin = Math.floor(lo / step) * step;
  const nmax = Math.ceil(hi / step) * step;
  const ticks = [];
  for (let v = nmin; v <= nmax + step / 2; v += step) {
    ticks.push(Math.round(v / step) * step);
  }
  return { min: nmin, max: nmax, step, ticks };
}
