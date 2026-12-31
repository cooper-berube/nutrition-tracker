/**
 * Local calendar dates as `YYYY-MM-DD` keys.
 *
 * Keys are always built from local date parts, never from `toISOString()`,
 * which is UTC and gives the wrong day in the evening west of Greenwich.
 * Arithmetic happens at local noon so daylight-saving shifts cannot move a
 * date across midnight.
 */

const KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

function pad(n) {
  return String(n).padStart(2, '0');
}

/**
 * Format a Date as a local date key.
 *
 * @param date - Any Date.
 * @returns The key, e.g. "2026-12-30".
 */
export function toKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}`;
}

/**
 * Return today's local date key.
 *
 * @param now - The current time, for testing.
 * @returns Today's key.
 */
export function todayKey(now = new Date()) {
  return toKey(now);
}

/**
 * Check whether a value is a real calendar date key.
 *
 * @param key - The value to check.
 * @returns True for a valid key such as "2026-02-28".
 */
export function isValidKey(key) {
  if (typeof key !== 'string') return false;
  const m = KEY_RE.exec(key);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return toKey(d) === key;
}

/**
 * Parse a date key to a Date at local noon.
 *
 * @param key - A date key.
 * @returns The Date.
 * @throws RangeError if the key is not a valid date.
 */
export function fromKey(key) {
  if (!isValidKey(key)) throw new RangeError(`Invalid date key: ${key}`);
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

/**
 * Add a number of calendar days to a date key.
 *
 * @param key - A date key.
 * @param days - Days to add; may be negative.
 * @returns The new key.
 */
export function addDays(key, days) {
  const d = fromKey(key);
  d.setDate(d.getDate() + days);
  return toKey(d);
}

/**
 * Count calendar days from one key to another.
 *
 * @param from - The start key.
 * @param to - The end key.
 * @returns Whole days; negative if `to` is earlier.
 */
export function daysBetween(from, to) {
  return Math.round((fromKey(to) - fromKey(from)) / MS_PER_DAY);
}

/**
 * List the keys of the `count` days ending on `endKey`, oldest first.
 *
 * @param endKey - The last day.
 * @param count - Number of days.
 * @returns Date keys.
 */
export function lastNDays(endKey, count) {
  const out = [];
  for (let i = count - 1; i >= 0; i -= 1) out.push(addDays(endKey, -i));
  return out;
}

/**
 * Describe a date key for headings: Today, Yesterday, or a short date.
 *
 * @param key - A date key.
 * @param today - Today's key.
 * @returns A label such as "Today" or "Mon, Dec 28".
 */
export function labelForKey(key, today = todayKey()) {
  const diff = daysBetween(today, key);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  const d = fromKey(key);
  const opts = { weekday: 'short', month: 'short', day: 'numeric' };
  if (d.getFullYear() !== fromKey(today).getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(undefined, opts);
}

/**
 * Format a date key as a short axis label, e.g. "12/30".
 *
 * @param key - A date key.
 * @returns The label.
 */
export function shortLabel(key) {
  const d = fromKey(key);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
