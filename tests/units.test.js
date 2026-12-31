import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as bmr from '../js/lib/bmr.js';
import * as u from '../js/lib/units.js';

function close(a, b, eps = 1e-6) {
  assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
}

test('pounds and kilograms round-trip', () => {
  close(u.lbToKg(1), 0.45359237);
  close(u.kgToLb(100), 220.4622622);
  close(u.fromKg(u.toKg(180, 'lb'), 'lb'), 180);
  assert.equal(u.toKg(70, 'kg'), 70);
  assert.throws(() => u.toKg(1, 'stone'), RangeError);
});

test('feet and inches convert to centimetres and back', () => {
  close(u.ftInToCm(5, 10), 177.8);
  assert.deepEqual(u.cmToFtIn(177.8), { feet: 5, inches: 10 });
  // 11.96 in rounds to 12.0 and must carry into feet.
  assert.deepEqual(u.cmToFtIn(u.ftInToCm(5, 11.96)), { feet: 6, inches: 0 });
});

test('water converts between ml and US fl oz', () => {
  close(u.toMl(8, 'oz'), 236.5882365);
  close(u.fromMl(u.toMl(64, 'oz'), 'oz'), 64);
  assert.equal(u.toMl(500, 'ml'), 500);
  assert.throws(() => u.fromMl(1, 'cup'), RangeError);
});

test('Mifflin-St Jeor matches the published formula', () => {
  // 10*80 + 6.25*180 - 5*30 + 5 = 1780
  assert.equal(
    bmr.mifflinStJeor({ sex: 'male', weightKg: 80, heightCm: 180, age: 30 }),
    1780,
  );
  // 10*60 + 6.25*165 - 5*40 - 161 = 1270.25
  assert.equal(
    bmr.mifflinStJeor({ sex: 'female', weightKg: 60, heightCm: 165, age: 40 }),
    1270.25,
  );
});

test('estimateCalories applies activity and goal', () => {
  const est = bmr.estimateCalories({
    sex: 'male',
    weightKg: 80,
    heightCm: 180,
    age: 30,
    activity: 'moderate',
    goal: 'lose',
  });
  assert.deepEqual(est, { bmr: 1780, tdee: 2759, calories: 2259 });
});

test('estimateCalories rejects missing inputs', () => {
  const base = {
    sex: 'female',
    weightKg: 60,
    heightCm: 165,
    age: 40,
    activity: 'light',
    goal: 'maintain',
  };
  assert.throws(() => bmr.estimateCalories({ ...base, age: Number.NaN }));
  assert.throws(() => bmr.estimateCalories({ ...base, sex: 'x' }));
  assert.throws(() => bmr.estimateCalories({ ...base, activity: 'x' }));
});

test('macroGrams splits calories by energy per gram', () => {
  assert.deepEqual(bmr.macroGrams(2000), { protein: 150, carbs: 200, fat: 67 });
});
