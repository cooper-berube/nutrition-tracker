import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as d from '../js/lib/dates.js';

// package.json runs tests with TZ=America/New_York so DST cases are real.

test('toKey uses local date parts, not UTC', () => {
  // 11:30 pm local on Dec 30 is already Dec 31 in UTC west of Greenwich.
  assert.equal(d.toKey(new Date(2026, 11, 30, 23, 30)), '2026-12-30');
  assert.equal(d.toKey(new Date(2026, 11, 31, 0, 5)), '2026-12-31');
});

test('isValidKey rejects malformed and impossible dates', () => {
  assert.ok(d.isValidKey('2024-02-29'));
  assert.ok(!d.isValidKey('2025-02-29'));
  assert.ok(!d.isValidKey('2026-13-01'));
  assert.ok(!d.isValidKey('2026-1-01'));
  assert.ok(!d.isValidKey(''));
  assert.ok(!d.isValidKey(null));
  assert.throws(() => d.fromKey('nope'), RangeError);
});

test('addDays crosses months, years and leap days', () => {
  assert.equal(d.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(d.addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(d.addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(d.addDays('2026-01-31', 30), '2026-03-02');
});

test('addDays and daysBetween are exact across DST changes', () => {
  // US DST starts 2026-03-08 and ends 2026-11-01.
  assert.equal(d.addDays('2026-03-07', 1), '2026-03-08');
  assert.equal(d.addDays('2026-03-08', 1), '2026-03-09');
  assert.equal(d.addDays('2026-10-31', 1), '2026-11-01');
  assert.equal(d.addDays('2026-11-01', 1), '2026-11-02');
  assert.equal(d.daysBetween('2026-03-01', '2026-03-15'), 14);
  assert.equal(d.daysBetween('2026-10-25', '2026-11-08'), 14);
  assert.equal(d.daysBetween('2026-11-08', '2026-10-25'), -14);
});

test('lastNDays lists days oldest first', () => {
  assert.deepEqual(d.lastNDays('2026-03-09', 3), [
    '2026-03-07',
    '2026-03-08',
    '2026-03-09',
  ]);
  const ninety = d.lastNDays('2026-12-30', 90);
  assert.equal(ninety.length, 90);
  assert.equal(ninety[0], '2026-10-02');
});

test('labelForKey names nearby days', () => {
  assert.equal(d.labelForKey('2026-12-30', '2026-12-30'), 'Today');
  assert.equal(d.labelForKey('2026-12-29', '2026-12-30'), 'Yesterday');
  assert.equal(d.labelForKey('2026-12-31', '2026-12-30'), 'Tomorrow');
});

test('todayKey reads the given clock', () => {
  assert.equal(d.todayKey(new Date(2026, 6, 4, 0, 0, 1)), '2026-07-04');
});

test('shortLabel formats month/day', () => {
  assert.equal(d.shortLabel('2026-01-05'), '1/5');
});
