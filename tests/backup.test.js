import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as backup from '../js/lib/backup.js';
import * as n from '../js/lib/nutrition.js';

function sampleData() {
  const food = n.makeFood({
    per100g: { calories: 380, protein: 13, carbs: 68, fat: null },
    servingGrams: 40,
  });
  const amount = { value: 1.5, unit: 'serving' };
  return {
    entries: [
      {
        id: 'e1',
        date: '2026-12-30',
        meal: 'breakfast',
        name: 'Oats',
        brand: null,
        source: 'usda',
        estimate: false,
        confidence: null,
        barcode: null,
        fdcId: 123,
        food,
        amount,
        nutrients: n.roundNutrients(n.nutrientsFor(food, amount)),
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    water: [{ id: 'w1', date: '2026-12-30', ml: 250, createdAt: 2 }],
    weights: [{ id: 'k1', date: '2026-12-29', kg: 78.2, createdAt: 3 }],
    meta: [
      { key: 'goals', value: { calories: 2000, protein: 150 } },
      { key: 'settings', value: { weightUnit: 'lb', geminiModel: 'x' } },
      { key: 'lastExport', value: 5 },
    ],
  };
}

test('backup round-trips through JSON unchanged', () => {
  const data = sampleData();
  const now = new Date(2026, 11, 30, 21, 0);
  const text = JSON.stringify(backup.makeBackup(data, now));
  const parsed = backup.parseBackup(text);
  assert.deepEqual(parsed.data, data);
  assert.deepEqual(parsed.counts, {
    entries: 1,
    water: 1,
    weights: 1,
    days: 1,
  });
  assert.equal(parsed.exportedAt.getTime(), now.getTime());
  // Unknown nutrients survive as null, not 0.
  assert.equal(parsed.data.entries[0].nutrients.fat, null);
});

test('backups never contain anything that looks like a secret', () => {
  const data = sampleData();
  data.meta.push({ key: 'geminiKey', value: 'AIza-SECRET' });
  data.meta[1].value.apiKey = 'SECRET2';
  const text = JSON.stringify(backup.makeBackup(data));
  assert.ok(!text.includes('SECRET'), text);
  assert.ok(text.includes('geminiModel'));
});

test('parseBackup rejects files from elsewhere and newer versions', () => {
  assert.throws(() => backup.parseBackup('not json'), /valid JSON/);
  assert.throws(() => backup.parseBackup('{"app":"other"}'), /isn't a backup/);
  const newer = { ...backup.makeBackup(sampleData()), version: 99 };
  assert.throws(() => backup.parseBackup(JSON.stringify(newer)), /newer/);
  const zero = { ...backup.makeBackup(sampleData()), version: 0 };
  assert.throws(() => backup.parseBackup(JSON.stringify(zero)), /unknown/);
});

test('parseBackup rejects bad records with a useful message', () => {
  const cases = [
    [(d) => (d.entries[0].date = '2026-02-30'), /Food record 1 .*date/],
    [(d) => (d.entries[0].meal = 'brunch'), /meal/],
    [(d) => (d.entries[0].amount.value = 0), /amount/],
    [(d) => (d.entries[0].amount.value = 1e9), /amount/],
    [(d) => (d.entries[0].food.values.calories = -5), /nutrient/],
    [(d) => (d.entries[0].nutrients.protein = 'lots'), /totals/],
    [(d) => d.entries.push({ ...d.entries[0] }), /repeats an id/],
    [(d) => (d.water[0].ml = -1), /Water record 1/],
    [(d) => (d.weights[0].kg = 0), /Weight record 1/],
    [(d) => delete d.weights, /Weight list is missing/],
    [(d) => (d.meta = [{ value: 1 }]), /settings/],
  ];
  for (const [mutate, pattern] of cases) {
    const b = backup.makeBackup(sampleData());
    mutate(b.data);
    assert.throws(
      () => backup.parseBackup(JSON.stringify(b)),
      (err) => err instanceof backup.BackupError && pattern.test(err.message),
      String(pattern),
    );
  }
});

test('an empty backup is valid', () => {
  const parsed = backup.parseBackup(
    JSON.stringify(
      backup.makeBackup({ entries: [], water: [], weights: [], meta: [] }),
    ),
  );
  assert.equal(parsed.counts.entries, 0);
});

test('backupFileName uses the local date', () => {
  assert.equal(
    backup.backupFileName(new Date(2026, 11, 30, 23, 59)),
    'macros-backup-2026-12-30.json',
  );
});

test('needsBackupReminder after 14 days without export', () => {
  const day = 86_400_000;
  const now = 100 * day;
  const r = (s) => backup.needsBackupReminder({ now, hasData: true, ...s });
  assert.equal(r({ lastExport: now - 13 * day }), false);
  assert.equal(r({ lastExport: now - 14 * day }), true);
  assert.equal(r({ lastExport: null, firstUse: now - 20 * day }), true);
  assert.equal(r({ lastExport: null, firstUse: now - 2 * day }), false);
  assert.equal(
    backup.needsBackupReminder({
      now,
      hasData: false,
      lastExport: null,
      firstUse: 0,
    }),
    false,
  );
});
