import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import * as gemini from '../js/api/gemini.js';
import * as image from '../js/lib/image.js';
import * as n from '../js/lib/nutrition.js';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function interaction(text) {
  return {
    id: 'x',
    status: 'completed',
    object: 'interaction',
    steps: [
      { type: 'thought', signature: 'abc' },
      { type: 'model_output', content: [{ type: 'text', text }] },
    ],
  };
}

test('buildInput puts the prompt first and the image after', () => {
  const input = gemini.buildInput({ text: 'large', imageBase64: 'AAAA' });
  assert.equal(input[0].type, 'text');
  assert.match(input[0].text, /Extra details from the user: large/);
  assert.deepEqual(input[1], {
    type: 'image',
    data: 'AAAA',
    mime_type: 'image/jpeg',
  });
  const textOnly = gemini.buildInput({ text: 'two eggs' });
  assert.equal(textOnly.length, 1);
  assert.match(textOnly[0].text, /The user ate: two eggs/);
});

test('extractText reads model_output steps and output_text', () => {
  assert.equal(gemini.extractText(interaction('{"items":[]}')), '{"items":[]}');
  assert.equal(gemini.extractText({ output_text: 'hi' }), 'hi');
  assert.equal(gemini.extractText({}), '');
});

test('parseJsonText tolerates code fences and surrounding prose', () => {
  assert.deepEqual(gemini.parseJsonText('{"items":[]}'), { items: [] });
  assert.deepEqual(gemini.parseJsonText('```json\n{"items":[]}\n```'), {
    items: [],
  });
  assert.deepEqual(gemini.parseJsonText('Here you go: {"items":[]} done'), {
    items: [],
  });
  assert.throws(() => gemini.parseJsonText('no json here'), {
    kind: 'bad-response',
  });
});

test('normalizeResult keeps unknowns unknown and cleans fields', () => {
  const items = gemini.normalizeResult({
    items: [
      {
        name: ' Toast ',
        grams: 30,
        calories: 80,
        protein: '3',
        carbs: null,
        fat: -1,
        confidence: 'HIGH',
      },
      { name: '', calories: null },
      { name: 'Coffee', grams: 0, calories: 2, confidence: 'sure' },
      'junk',
    ],
  });
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    name: 'Toast',
    grams: 30,
    nutrients: { calories: 80, protein: 3, carbs: null, fat: null },
    confidence: 'high',
  });
  assert.equal(items[1].grams, null);
  assert.equal(items[1].confidence, null);
  assert.throws(() => gemini.normalizeResult({ foods: [] }), {
    kind: 'bad-response',
  });
});

test('toDraftFields rescales by grams around the estimated portion', () => {
  const f = gemini.toDraftFields({
    name: 'Rice',
    grams: 150,
    nutrients: { calories: 195, protein: 4, carbs: 42, fat: null },
    confidence: 'medium',
  });
  assert.deepEqual(f.amount, { value: 150, unit: 'g' });
  const same = n.nutrientsFor(f.food, f.amount);
  assert.equal(same.calories, 195);
  const half = n.nutrientsFor(f.food, { value: 75, unit: 'g' });
  assert.equal(half.calories, 97.5);
  assert.equal(half.fat, null);
  const noGrams = gemini.toDraftFields({
    name: 'Soup',
    grams: null,
    nutrients: n.makeNutrients({ calories: 200 }),
    confidence: null,
  });
  assert.deepEqual(noGrams.amount, { value: 1, unit: 'serving' });
});

test('classifyError maps Google error bodies', () => {
  const invalid = {
    error: {
      code: 400,
      message: 'API key not valid. Please pass a valid API key.',
      status: 'INVALID_ARGUMENT',
      details: [{ reason: 'API_KEY_INVALID' }],
    },
  };
  assert.equal(gemini.classifyError(400, invalid, 'm').kind, 'invalid-key');
  // Google sometimes wraps errors in an array.
  assert.equal(gemini.classifyError(400, [invalid], 'm').kind, 'invalid-key');
  const quota = { error: { status: 'RESOURCE_EXHAUSTED' } };
  assert.equal(gemini.classifyError(429, quota, 'm').kind, 'rate-limit');
  assert.equal(gemini.classifyError(403, null, 'm').kind, 'invalid-key');
  const missing = gemini.classifyError(404, null, 'gemini-x');
  assert.equal(missing.kind, 'model-not-found');
  assert.match(missing.message, /gemini-x/);
  assert.equal(gemini.classifyError(400, {}, 'm').kind, 'bad-request');
  assert.equal(gemini.classifyError(503, null, 'm').kind, 'server');
});

test('estimateMeal requires a key', async () => {
  await assert.rejects(
    gemini.estimateMeal({ text: 'egg' }, { apiKey: '', model: 'm' }),
    { kind: 'missing-key' },
  );
});

test('estimateMeal sends the key in a header and parses items', async () => {
  let req = null;
  globalThis.fetch = async (url, init) => {
    req = { url, init };
    const text = JSON.stringify({
      items: [
        {
          name: 'Egg',
          grams: 50,
          calories: 72,
          protein: 6,
          carbs: 0.4,
          fat: 5,
          confidence: 'high',
        },
      ],
    });
    return new Response(JSON.stringify(interaction(text)));
  };
  const items = await gemini.estimateMeal(
    { text: 'one egg' },
    { apiKey: 'SECRET', model: 'gemini-3.5-flash-lite' },
  );
  assert.equal(items[0].name, 'Egg');
  assert.ok(!req.url.includes('SECRET'), 'key must not be in the URL');
  assert.equal(req.init.headers['x-goog-api-key'], 'SECRET');
  assert.ok(!('Api-Revision' in req.init.headers));
  const sent = JSON.parse(req.init.body);
  assert.equal(sent.model, 'gemini-3.5-flash-lite');
  assert.equal(sent.response_format.mime_type, 'application/json');
});

test('estimateMeal retries without response_format after a 400', async () => {
  const bodies = [];
  globalThis.fetch = async (url, init) => {
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) {
      return new Response(
        JSON.stringify({
          error: { message: 'Unknown name "response_format"' },
        }),
        { status: 400 },
      );
    }
    return new Response(JSON.stringify(interaction('{"items":[]}')));
  };
  const items = await gemini.estimateMeal(
    { text: 'nothing' },
    { apiKey: 'k', model: 'm' },
  );
  assert.deepEqual(items, []);
  assert.equal(bodies.length, 2);
  assert.ok(!('response_format' in bodies[1]));
});

test('estimateMeal reports unreadable or failed responses', async () => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify(interaction('I think it is pasta.')));
  await assert.rejects(
    gemini.estimateMeal({ text: 'x' }, { apiKey: 'k', model: 'm' }),
    { kind: 'bad-response' },
  );
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ status: 'failed', steps: [] }));
  await assert.rejects(
    gemini.estimateMeal({ text: 'x' }, { apiKey: 'k', model: 'm' }),
    { kind: 'bad-response' },
  );
});

test('fitWithin keeps aspect ratio and never enlarges', () => {
  assert.deepEqual(image.fitWithin(4032, 3024), { width: 1024, height: 768 });
  assert.deepEqual(image.fitWithin(3024, 4032), { width: 768, height: 1024 });
  assert.deepEqual(image.fitWithin(800, 600), { width: 800, height: 600 });
  assert.deepEqual(image.fitWithin(5000, 10), { width: 1024, height: 2 });
});
