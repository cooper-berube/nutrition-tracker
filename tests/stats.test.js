import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as stats from '../js/lib/stats.js';

test('dailyTotals marks empty days as no data, not zero', () => {
  const keys = ['2026-12-28', '2026-12-29', '2026-12-30'];
  const entries = [
    {
      date: '2026-12-28',
      nutrients: { calories: 500, protein: 20, carbs: null, fat: 10 },
    },
    {
      date: '2026-12-28',
      nutrients: { calories: 300, protein: 10, carbs: 40, fat: 5 },
    },
    {
      date: '2026-12-30',
      nutrients: { calories: 0, protein: 0, carbs: 0, fat: 0 },
    },
    { date: '2026-11-01', nutrients: { calories: 999 } },
  ];
  const days = stats.dailyTotals(entries, keys);
  assert.equal(days[0].count, 2);
  assert.equal(days[0].totals.calories, 800);
  assert.equal(days[0].unknown.carbs, 1);
  assert.equal(days[1].totals, null);
  assert.equal(days[2].totals.calories, 0);
});

test('weightPerDay keeps the latest weigh-in for each day', () => {
  const keys = ['2026-12-29', '2026-12-30'];
  const weights = [
    { date: '2026-12-30', kg: 80, createdAt: 1 },
    { date: '2026-12-30', kg: 79.5, createdAt: 2 },
  ];
  assert.deepEqual(stats.weightPerDay(weights, keys), [null, 79.5]);
});

test('mean ignores nulls', () => {
  assert.equal(stats.mean([1, null, 3]), 2);
  assert.equal(stats.mean([null]), null);
  assert.equal(stats.mean([]), null);
});

test('totalWater ignores bad amounts', () => {
  assert.equal(stats.totalWater([{ ml: 250 }, { ml: -5 }, { ml: 500 }]), 750);
  assert.equal(stats.totalWater([]), 0);
});

test('niceScale picks round ticks', () => {
  assert.deepEqual(stats.niceScale(0, 2300, 4), {
    min: 0,
    max: 2500,
    step: 500,
    ticks: [0, 500, 1000, 1500, 2000, 2500],
  });
  const w = stats.niceScale(171.2, 174.9, 4);
  assert.equal(w.min, 171);
  assert.equal(w.max, 175);
  const flat = stats.niceScale(80, 80, 4);
  assert.ok(flat.min < 80 && flat.max > 80);
});

test('dailyTotals reports a nutrient as null when every entry lacks it', () => {
  const keys = ['2026-12-28'];
  const entries = [
    {
      date: '2026-12-28',
      nutrients: { calories: null, protein: 20, carbs: null, fat: null },
    },
    {
      date: '2026-12-28',
      nutrients: { calories: null, protein: null, carbs: 30, fat: null },
    },
  ];
  const [day] = stats.dailyTotals(entries, keys);
  assert.equal(day.totals.calories, null);
  assert.equal(day.totals.fat, null);
  // Partly known stays a sum of what is known; unknown counts flag it.
  assert.equal(day.totals.protein, 20);
  assert.equal(day.totals.carbs, 30);
  assert.equal(day.unknown.carbs, 1);
});
