/**
 * Meal estimates from Google Gemini via the Interactions API.
 *
 * Google's 3.x models are served only by `POST /v1beta/interactions` (the
 * older generateContent endpoint returns 404 for them). The documented
 * `Api-Revision` header is left out because the endpoint's CORS policy
 * rejects it from browsers. Without that header the server's handling of
 * `response_format` can't be confirmed, so the prompt also states the
 * schema, every response is validated here, and a request rejected for
 * its format is retried once without `response_format`.
 */

import * as errors from './errors.js';
import * as nutrition from '../lib/nutrition.js';

const SERVICE = 'Gemini';
const ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/interactions';
const TIMEOUT_MS = 60_000;

/** Allowed confidence labels. */
export const CONFIDENCE = ['high', 'medium', 'low'];

/** JSON Schema for the model's answer. */
export const RESULT_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          grams: { type: 'number' },
          calories: { type: 'number' },
          protein: { type: 'number' },
          carbs: { type: 'number' },
          fat: { type: 'number' },
          confidence: { type: 'string', enum: CONFIDENCE },
        },
        required: [
          'name',
          'grams',
          'calories',
          'protein',
          'carbs',
          'fat',
          'confidence',
        ],
      },
    },
  },
  required: ['items'],
};

const INSTRUCTIONS = `You estimate nutrition for a food diary.
List each distinct food or drink as its own item. For each item give:
- name: short, specific name (e.g. "Scrambled eggs", "Whole wheat toast")
- grams: estimated weight of the portion eaten, in grams
- calories: kcal for that portion
- protein, carbs, fat: grams for that portion
- confidence: "high", "medium" or "low" for how sure you are
Use typical recipes and portion sizes when unsure, and lower the
confidence. Include cooking oils, sauces and drinks you can see or that are
described. If there is no food, return {"items": []}.
Respond with JSON only, no other text, exactly in this shape:
{"items":[{"name":"","grams":0,"calories":0,"protein":0,"carbs":0,"fat":0,"confidence":"medium"}]}`;

/**
 * Build the Interactions API `input` array.
 *
 * @param request - `{ text, imageBase64 }`; either may be empty.
 * @returns The input parts.
 */
export function buildInput({ text = '', imageBase64 = null }) {
  const note = text.trim();
  let prompt = INSTRUCTIONS;
  if (imageBase64) {
    prompt += '\n\nEstimate the meal in this photo.';
    if (note) prompt += `\nExtra details from the user: ${note}`;
  } else {
    prompt += `\n\nThe user ate: ${note}`;
  }
  const input = [{ type: 'text', text: prompt }];
  if (imageBase64) {
    input.push({ type: 'image', data: imageBase64, mime_type: 'image/jpeg' });
  }
  return input;
}

/**
 * Pull the model's text out of an Interactions API response.
 *
 * @param body - The parsed response.
 * @returns The concatenated output text, or ''.
 */
export function extractText(body) {
  if (typeof body?.output_text === 'string') return body.output_text;
  const parts = [];
  for (const step of body?.steps ?? []) {
    if (step?.type !== 'model_output') continue;
    for (const block of step.content ?? []) {
      if (block?.type === 'text' && typeof block.text === 'string') {
        parts.push(block.text);
      }
    }
  }
  return parts.join('');
}

/**
 * Parse JSON from model text, tolerating Markdown code fences.
 *
 * @param text - The model's output.
 * @returns The parsed value.
 * @throws ApiError if no JSON object can be read.
 */
export function parseJsonText(text) {
  const trimmed = String(text ?? '').trim();
  const candidates = [trimmed];
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced) candidates.push(fenced[1].trim());
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) {
    candidates.push(trimmed.slice(start, end + 1));
  }
  for (const c of candidates) {
    try {
      return JSON.parse(c);
    } catch {
      // Try the next candidate.
    }
  }
  throw badResponse();
}

function badResponse() {
  return new errors.ApiError(
    'bad-response',
    "The AI's answer couldn't be read. Try again, or enter the food " +
      'manually.',
    { service: SERVICE },
  );
}

/**
 * Validate and normalise the model's JSON into estimate items.
 *
 * Missing or invalid numbers become unknown (null), never zero.
 *
 * @param data - Parsed JSON from the model.
 * @returns Items: `{ name, grams, nutrients, confidence }`.
 * @throws ApiError if the shape is wrong.
 */
export function normalizeResult(data) {
  const list = Array.isArray(data) ? data : data?.items;
  if (!Array.isArray(list)) throw badResponse();
  const items = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    const nutrients = nutrition.makeNutrients(raw);
    const hasNumbers = nutrition.NUTRIENTS.some((k) => nutrients[k] !== null);
    if (!name && !hasNumbers) continue;
    const grams = nutrition.toNutrientValue(raw.grams);
    const confidence = String(raw.confidence ?? '').toLowerCase();
    items.push({
      name: name.slice(0, 120) || 'Unnamed item',
      grams: grams && grams > 0 ? grams : null,
      nutrients,
      confidence: CONFIDENCE.includes(confidence) ? confidence : null,
    });
  }
  return items;
}

/**
 * Convert an estimate item into draft item fields.
 *
 * The estimate is stored per serving, where one serving is the estimated
 * portion, so changing grams or servings rescales the numbers.
 *
 * @param item - From normalizeResult.
 * @returns `{ name, food, amount, confidence }`.
 */
export function toDraftFields(item) {
  const food = nutrition.makeFood({
    perServing: item.nutrients,
    servingGrams: item.grams,
    servingLabel: 'AI portion',
  });
  return {
    name: item.name,
    food,
    confidence: item.confidence,
    amount: item.grams
      ? { value: Math.round(item.grams), unit: 'g' }
      : { value: 1, unit: 'serving' },
  };
}

function errorMessage(body) {
  const e = Array.isArray(body) ? body[0]?.error : body?.error;
  return {
    message: typeof e?.message === 'string' ? e.message : '',
    reason: e?.details?.find?.((d) => d?.reason)?.reason ?? '',
    status: e?.status ?? '',
  };
}

/**
 * Map a Gemini error response to an ApiError.
 *
 * @param status - HTTP status.
 * @param body - Parsed error body, or null.
 * @param model - The model name, for messages.
 * @returns The error.
 */
export function classifyError(status, body, model) {
  const { message, reason, status: code } = errorMessage(body);
  const opts = { service: SERVICE, status };
  if (reason === 'API_KEY_INVALID' || /api key not valid/i.test(message)) {
    return new errors.ApiError(
      'invalid-key',
      'Gemini rejected the API key. Check it in Settings.',
      opts,
    );
  }
  if (status === 429 || code === 'RESOURCE_EXHAUSTED') {
    return new errors.ApiError(
      'rate-limit',
      'Gemini rate limit or free-tier quota reached. Wait a minute (daily ' +
        'limits reset at midnight Pacific time), or enter food manually.',
      opts,
    );
  }
  if (status === 401 || status === 403) {
    return new errors.ApiError(
      'invalid-key',
      "This Gemini key isn't allowed to use the API. Check the key and " +
        'that the Gemini API is enabled for its project.',
      opts,
    );
  }
  if (status === 404) {
    return new errors.ApiError(
      'model-not-found',
      `The model "${model}" wasn't found. Check the model name in Settings.`,
      opts,
    );
  }
  if (status === 400) {
    return new errors.ApiError(
      'bad-request',
      'Gemini could not process this request. Try a different photo or ' +
        'description.',
      opts,
    );
  }
  return new errors.ApiError(
    status >= 500 ? 'server' : 'bad-response',
    `Gemini returned an error (${status}). Try again later.`,
    opts,
  );
}

async function send(body, apiKey, model) {
  return errors.fetchJson(ENDPOINT, {
    service: SERVICE,
    timeoutMs: TIMEOUT_MS,
    classify: (status, errBody) => classifyError(status, errBody, model),
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
    },
  });
}

/**
 * Ask Gemini to estimate a meal from a photo and/or a description.
 *
 * @param request - `{ text, imageBase64 }`.
 * @param options - `{ apiKey, model }`.
 * @returns Estimate items (possibly empty if no food was found).
 * @throws ApiError for missing keys, network, quota or response problems.
 */
export async function estimateMeal(request, { apiKey, model }) {
  if (!apiKey) {
    throw new errors.ApiError(
      'missing-key',
      'Add your Gemini API key in Settings to use AI logging.',
      { service: SERVICE },
    );
  }
  const base = { model, input: buildInput(request) };
  let body;
  try {
    body = await send(
      {
        ...base,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RESULT_SCHEMA,
        },
      },
      apiKey,
      model,
    );
  } catch (err) {
    // An unsupported response_format is the likely cause of a plain 400;
    // the prompt alone still asks for the same JSON.
    if (err instanceof errors.ApiError && err.kind === 'bad-request') {
      body = await send(base, apiKey, model);
    } else {
      throw err;
    }
  }
  if (body?.status === 'failed') throw badResponse();
  const text = extractText(body);
  if (!text.trim()) throw badResponse();
  return normalizeResult(parseJsonText(text));
}
