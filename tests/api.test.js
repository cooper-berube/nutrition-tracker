import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import * as errors from '../js/api/errors.js';
import * as off from '../js/api/off.js';
import * as usda from '../js/api/usda.js';
import * as n from '../js/lib/nutrition.js';

function close(a, b, eps = 1e-6) {
  assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
}

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function fakeFetch(status, body) {
  globalThis.fetch = async () =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status,
    });
}

test('cleanBarcode keeps plausible digit strings', () => {
  assert.equal(off.cleanBarcode(' 0123-4567 8905 '), '012345678905');
  assert.equal(off.cleanBarcode('1234567'), null);
  assert.equal(off.cleanBarcode('123456789012345'), null);
  assert.equal(off.cleanBarcode(''), null);
});

test('OFF energy prefers kcal, then converts kJ', () => {
  assert.equal(off.offEnergyKcal({ 'energy-kcal_100g': 539 }, '_100g'), 539);
  close(off.offEnergyKcal({ 'energy-kj_100g': 2252 }, '_100g'), 2252 / 4.184);
  close(off.offEnergyKcal({ energy_100g: 418.4 }, '_100g'), 100);
  assert.equal(off.offEnergyKcal({}, '_100g'), null);
});

test('OFF product per 100 g with serving size', () => {
  const p = off.parseProduct(
    {
      product_name: 'Oat Bar',
      brands: 'Acme, Acme Foods',
      serving_size: '1 bar (40 g)',
      serving_quantity: '40',
      serving_quantity_unit: 'g',
      nutriments: {
        'energy-kj_100g': 1674,
        proteins_100g: 10,
        carbohydrates_100g: 60,
        // Fat missing: must stay unknown.
      },
    },
    '5000000000001',
  );
  assert.equal(p.name, 'Oat Bar');
  assert.equal(p.brand, 'Acme');
  assert.ok(p.hasNutrition);
  assert.equal(p.food.basis, '100g');
  assert.equal(p.food.servingGrams, 40);
  const one = n.nutrientsFor(p.food, { value: 1, unit: 'serving' });
  close(one.calories, (1674 / 4.184) * 0.4);
  close(one.protein, 4);
  assert.equal(one.fat, null);
});

test('OFF product with only per-serving data', () => {
  const p = off.parseProduct(
    {
      product_name: 'Drink',
      nutriments: { 'energy-kcal_serving': 120, sugars_serving: 30 },
    },
    '12345678',
  );
  assert.equal(p.food.basis, 'serving');
  assert.equal(p.food.values.calories, 120);
  assert.equal(p.food.values.carbs, null);
});

test('OFF product without nutrition is flagged', () => {
  const p = off.parseProduct({ nutriments: {} }, '12345678');
  assert.equal(p.hasNutrition, false);
  assert.equal(p.name, 'Product 12345678');
});

test('lookupBarcode returns null for status 0 and for 404', async () => {
  fakeFetch(200, { status: 0, status_verbose: 'product not found' });
  assert.equal(await off.lookupBarcode('12345678'), null);
  fakeFetch(404, { status: 0 });
  assert.equal(await off.lookupBarcode('12345678'), null);
});

test('lookupBarcode parses a found product', async () => {
  fakeFetch(200, {
    status: 1,
    product: {
      product_name: 'Nutella',
      nutriments: { 'energy-kcal_100g': 539 },
    },
  });
  const p = await off.lookupBarcode('3017620422003');
  assert.equal(p.name, 'Nutella');
  assert.equal(p.food.values.calories, 539);
});

test('USDA energy falls back to Atwater and kJ', () => {
  const kcal = [{ nutrientId: 1008, unitName: 'KCAL', value: 89 }];
  assert.equal(usda.usdaEnergyKcal(kcal), 89);
  const atwater = [{ nutrientId: 2047, unitName: 'KCAL', value: 95 }];
  assert.equal(usda.usdaEnergyKcal(atwater), 95);
  const kj = [{ nutrientId: 1062, unitName: 'kJ', value: 418.4 }];
  close(usda.usdaEnergyKcal(kj), 100);
  assert.equal(usda.usdaEnergyKcal([]), null);
});

test('USDA branded result keeps serving size and title-cases', () => {
  const r = usda.parseFood({
    fdcId: 1,
    description: 'PEANUT BUTTER',
    dataType: 'Branded',
    brandOwner: 'Acme',
    servingSize: 32,
    servingSizeUnit: 'g',
    householdServingFullText: '2 Tbsp',
    foodNutrients: [
      { nutrientId: 1008, unitName: 'KCAL', value: 600 },
      { nutrientId: 1003, unitName: 'G', value: 25 },
      { nutrientId: 1004, unitName: 'G', value: 50 },
    ],
  });
  assert.equal(r.name, 'Peanut Butter');
  assert.equal(r.food.servingGrams, 32);
  assert.equal(r.food.servingLabel, '2 Tbsp');
  const one = n.nutrientsFor(r.food, { value: 1, unit: 'serving' });
  close(one.calories, 192);
  assert.equal(one.carbs, null);
});

test('USDA generic result is per 100 g without serving', () => {
  const r = usda.parseFood({
    description: 'Bananas, raw',
    dataType: 'SR Legacy',
    foodNutrients: [{ nutrientId: 1008, unitName: 'KCAL', value: 89 }],
  });
  assert.equal(r.name, 'Bananas, raw');
  assert.deepEqual(n.unitsFor(r.food), ['g']);
});

test('searchFoods needs a key and maps HTTP errors', async () => {
  await assert.rejects(usda.searchFoods('apple', ''), (err) => {
    return err instanceof errors.ApiError && err.kind === 'missing-key';
  });
  fakeFetch(403, { error: { code: 'API_KEY_INVALID' } });
  await assert.rejects(usda.searchFoods('apple', 'bad'), {
    kind: 'invalid-key',
  });
  fakeFetch(429, {});
  await assert.rejects(usda.searchFoods('apple', 'k'), { kind: 'rate-limit' });
  fakeFetch(200, 'not json');
  await assert.rejects(usda.searchFoods('apple', 'k'), {
    kind: 'bad-response',
  });
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(usda.searchFoods('apple', 'k'), { kind: 'network' });
});

test('searchFoods sends the key and parses results', async () => {
  let seen = null;
  globalThis.fetch = async (url) => {
    seen = new URL(url);
    return new Response(JSON.stringify({ foods: [{ description: 'Apple' }] }));
  };
  const foods = await usda.searchFoods('apple', 'KEY', 'branded');
  assert.equal(foods[0].name, 'Apple');
  assert.equal(seen.searchParams.get('api_key'), 'KEY');
  assert.equal(seen.searchParams.get('dataType'), 'Branded');
});
