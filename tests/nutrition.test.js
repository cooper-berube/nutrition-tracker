import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as n from '../js/lib/nutrition.js';

const NONE = { calories: null, protein: null, carbs: null, fat: null };

function close(a, b, eps = 1e-9) {
  assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
}

test('toNutrientValue treats missing and invalid values as unknown', () => {
  assert.equal(n.toNutrientValue(null), null);
  assert.equal(n.toNutrientValue(undefined), null);
  assert.equal(n.toNutrientValue(''), null);
  assert.equal(n.toNutrientValue('abc'), null);
  assert.equal(n.toNutrientValue(-1), null);
  assert.equal(n.toNutrientValue(Number.NaN), null);
  assert.equal(n.toNutrientValue(0), 0);
  assert.equal(n.toNutrientValue('12.5'), 12.5);
  assert.equal(n.toNutrientValue(' 7 '), 7);
  // Number() would turn these into 0 or 1; they must stay unknown.
  assert.equal(n.toNutrientValue('   '), null);
  assert.equal(n.toNutrientValue(false), null);
  assert.equal(n.toNutrientValue(true), null);
  assert.equal(n.toNutrientValue([]), null);
  assert.equal(n.toNutrientValue('0x10'), null);
  assert.equal(n.toNutrientValue('1e3'), null);
  assert.equal(n.toNutrientValue(Infinity), null);
});

test('toggling units back and forth keeps the same totals', () => {
  const food = n.makeFood({
    per100g: { calories: 500 },
    servingGrams: 28.35,
  });
  const serving = { value: 1, unit: 'serving' };
  const grams = n.convertAmount(food, serving, 'g');
  const back = n.convertAmount(food, grams, 'serving');
  const kcal = n.nutrientsFor(food, serving).calories;
  close(n.nutrientsFor(food, grams).calories, kcal);
  close(n.nutrientsFor(food, back).calories, kcal);
});

test('energyToKcal converts kJ and keeps unknown', () => {
  close(n.energyToKcal(418.4, 'kJ'), 100);
  close(n.energyToKcal(418.4, 'KJ'), 100);
  assert.equal(n.energyToKcal(250, 'kcal'), 250);
  assert.equal(n.energyToKcal(null, 'kJ'), null);
  assert.throws(() => n.energyToKcal(1, 'cal'), RangeError);
});

test('per-100g food scales by grams', () => {
  const food = n.makeFood({
    per100g: { calories: 200, protein: 10, carbs: 20, fat: null },
  });
  assert.equal(food.basis, '100g');
  const r = n.nutrientsFor(food, { value: 50, unit: 'g' });
  assert.deepEqual(r, { calories: 100, protein: 5, carbs: 10, fat: null });
  assert.deepEqual(n.unitsFor(food), ['g']);
});

test('per-100g food with serving weight scales by servings', () => {
  const food = n.makeFood({
    per100g: { calories: 400, protein: 8, carbs: 60, fat: 12 },
    servingGrams: 30,
  });
  assert.deepEqual(n.unitsFor(food), ['g', 'serving']);
  const r = n.nutrientsFor(food, { value: 2, unit: 'serving' });
  close(r.calories, 240);
  close(r.fat, 7.2);
});

test('per-serving food without weight only supports servings', () => {
  const food = n.makeFood({ perServing: { calories: 150 } });
  assert.equal(food.basis, 'serving');
  assert.deepEqual(n.unitsFor(food), ['serving']);
  const r = n.nutrientsFor(food, { value: 1.5, unit: 'serving' });
  assert.equal(r.calories, 225);
  assert.deepEqual(n.nutrientsFor(food, { value: 100, unit: 'g' }), NONE);
});

test('per-serving food with weight converts grams', () => {
  const food = n.makeFood({
    perServing: { calories: 120, protein: 4 },
    servingGrams: 40,
  });
  assert.deepEqual(n.unitsFor(food), ['serving', 'g']);
  const r = n.nutrientsFor(food, { value: 20, unit: 'g' });
  close(r.calories, 60);
  close(r.protein, 2);
});

test('makeFood prefers per-100g and fills gaps from per-serving', () => {
  const food = n.makeFood({
    per100g: { calories: 500, protein: null },
    perServing: { calories: 100, protein: 6 },
    servingGrams: 20,
  });
  assert.equal(food.basis, '100g');
  assert.equal(food.values.calories, 500);
  close(food.values.protein, 30);
});

test('makeFood uses per-serving when per-100g lacks calories', () => {
  const food = n.makeFood({
    per100g: { calories: null, protein: null },
    perServing: { calories: 90 },
  });
  assert.equal(food.basis, 'serving');
  assert.equal(food.values.calories, 90);
});

test('missing data stays unknown, never zero', () => {
  const food = n.makeFood({});
  assert.deepEqual(n.nutrientsFor(food, { value: 1, unit: 'serving' }), NONE);
});

test('invalid amounts give unknown nutrients', () => {
  const food = n.makeFood({ per100g: { calories: 100 } });
  const blank = n.nutrientsFor(food, { value: null, unit: 'g' });
  assert.equal(blank.calories, null);
  const negative = n.nutrientsFor(food, { value: -5, unit: 'g' });
  assert.equal(negative.calories, null);
  assert.equal(n.factorFor(food, { value: 1, unit: 'cup' }), null);
});

test('zero amount gives zero, not unknown', () => {
  const food = n.makeFood({ per100g: { calories: 100, fat: null } });
  const r = n.nutrientsFor(food, { value: 0, unit: 'g' });
  assert.equal(r.calories, 0);
  assert.equal(r.fat, null);
});

test('convertAmount keeps the same quantity', () => {
  const food = n.makeFood({ per100g: { calories: 100 }, servingGrams: 25 });
  assert.deepEqual(
    n.convertAmount(food, { value: 2, unit: 'serving' }, 'g'),
    { value: 50, unit: 'g' },
  );
  assert.deepEqual(
    n.convertAmount(food, { value: 75, unit: 'g' }, 'serving'),
    { value: 3, unit: 'serving' },
  );
});

test('convertAmount falls back to a default without serving weight', () => {
  const food = n.makeFood({ perServing: { calories: 100 } });
  assert.deepEqual(
    n.convertAmount(food, { value: 2, unit: 'serving' }, 'g'),
    { value: 100, unit: 'g' },
  );
});

test('withNutrientAt solves the basis so amounts still rescale', () => {
  let food = n.makeFood({ per100g: { calories: 100 } });
  const amount = { value: 150, unit: 'g' };
  food = n.withNutrientAt(food, amount, 'calories', 300);
  close(food.values.calories, 200);
  close(n.nutrientsFor(food, { value: 50, unit: 'g' }).calories, 100);
  food = n.withNutrientAt(food, amount, 'protein', null);
  assert.equal(food.values.protein, null);
});

test('withNutrientAt ignores a zero amount', () => {
  const food = n.makeFood({ per100g: { calories: 100 } });
  const same = n.withNutrientAt(food, { value: 0, unit: 'g' }, 'calories', 5);
  assert.equal(same, food);
});

test('withServingGrams enables gram amounts on serving foods', () => {
  let food = n.makeFood({ perServing: { calories: 200 } });
  food = n.withServingGrams(food, 50);
  close(n.nutrientsFor(food, { value: 100, unit: 'g' }).calories, 400);
  assert.equal(n.withServingGrams(food, 0).servingGrams, null);
});

test('gramsFor handles both units', () => {
  const food = n.makeFood({ per100g: { calories: 1 }, servingGrams: 30 });
  assert.equal(n.gramsFor(food, { value: 2, unit: 'serving' }), 60);
  assert.equal(n.gramsFor(food, { value: 12, unit: 'g' }), 12);
  const noWeight = n.makeFood({ perServing: { calories: 1 } });
  assert.equal(n.gramsFor(noWeight, { value: 1, unit: 'serving' }), null);
});

test('sumNutrients counts unknowns separately', () => {
  const r = n.sumNutrients([
    { calories: 100, protein: 5, carbs: null, fat: 1 },
    { calories: 50, protein: null, carbs: null, fat: 2 },
  ]);
  assert.deepEqual(r.totals, { calories: 150, protein: 5, carbs: 0, fat: 3 });
  assert.deepEqual(r.unknown, { calories: 0, protein: 1, carbs: 2, fat: 0 });
});

test('roundNutrients rounds to one decimal and keeps null', () => {
  assert.deepEqual(
    n.roundNutrients({ calories: 123.456, protein: 0.04, carbs: null, fat: 2 }),
    { calories: 123.5, protein: 0, carbs: null, fat: 2 },
  );
});

test('stepAmount snaps to a sensible grid', () => {
  const g = (value) => ({ value, unit: 'g' });
  assert.deepEqual(n.stepAmount(g(150), 1), g(160));
  assert.deepEqual(n.stepAmount(g(150), -1), g(140));
  assert.deepEqual(n.stepAmount(g(147), 1), g(150));
  assert.deepEqual(n.stepAmount(g(147), -1), g(140));
  assert.deepEqual(n.stepAmount(g(45), 1), g(50));
  assert.deepEqual(n.stepAmount(g(50), -1), g(45));
  assert.deepEqual(n.stepAmount(g(300), -1), g(290));
  assert.deepEqual(n.stepAmount(g(300), 1), g(325));
  // Never reaches zero.
  assert.deepEqual(n.stepAmount(g(5), -1), g(5));
  assert.deepEqual(n.stepAmount(g(3), -1), g(3));
  const s = (value) => ({ value, unit: 'serving' });
  assert.deepEqual(n.stepAmount(s(1), 1), s(1.25));
  assert.deepEqual(n.stepAmount(s(1.25), 1), s(1.5));
  assert.deepEqual(n.stepAmount(s(1), -1), s(0.75));
  assert.deepEqual(n.stepAmount(s(0.25), -1), s(0.25));
  assert.deepEqual(n.stepAmount(s(1.5), -1), s(1));
});
