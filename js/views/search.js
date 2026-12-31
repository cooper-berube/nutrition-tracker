/** Search results: an AI estimate option plus USDA FoodData Central. */

import * as db from '../db.js';
import * as errors from '../api/errors.js';
import * as usda from '../api/usda.js';
import * as draft from '../draft.js';
import * as dates from '../lib/dates.js';
import * as ui from '../ui/components.js';

const { el } = ui;

/** The tab this view belongs to. */
export const tab = 'today';

/**
 * Render the search screen.
 *
 * @param root - Container element.
 * @param route - `{ params }` with `date`, `meal` and `q`.
 */
export async function render(root, { params }) {
  const date = dates.isValidKey(params.get('date'))
    ? params.get('date')
    : dates.todayKey();
  const meal = draft.isMeal(params.get('meal'))
    ? params.get('meal')
    : draft.mealForTime();
  const apiKey = await db.getSecret('usdaKey');
  const state = { filter: 'generic', requestId: 0 };

  const input = el('input', {
    type: 'search',
    class: 'input',
    enterkeyhint: 'search',
    autocomplete: 'off',
    placeholder: 'Two eggs and toast',
    'aria-label': 'Search or describe it',
    value: params.get('q') ?? '',
  });
  const aiRow = el('div');
  const results = el('div', { 'aria-live': 'polite' });

  const paintAiRow = (q) => {
    ui.replace(
      aiRow,
      q
        ? el(
            'a',
            {
              class: 'ai-row',
              href:
                `#/ai?mode=text&date=${date}&meal=${meal}` +
                `&q=${encodeURIComponent(q)}`,
            },
            el('span', { class: 'ai-row-title' }, `Estimate “${q}” with AI`),
            el(
              'span',
              { class: 'ai-row-detail' },
              'Best for meals with several foods',
            ),
          )
        : null,
    );
  };

  const resultRow = (item) => {
    const serving = item.food.servingGrams;
    return el(
      'li',
      null,
      el(
        'button',
        {
          type: 'button',
          class: 'food-row',
          onclick: () => {
            draft.setDraft({
              date,
              meal,
              items: [
                draft.makeItem({
                  name: item.name,
                  brand: item.brand,
                  food: item.food,
                  fdcId: item.fdcId,
                  source: 'usda',
                  amount: serving
                    ? { value: 1, unit: 'serving' }
                    : { value: 100, unit: 'g' },
                }),
              ],
            });
            location.hash = '#/review';
          },
        },
        el(
          'span',
          { class: 'food-main' },
          el('span', { class: 'food-name' }, item.name),
          el(
            'span',
            { class: 'food-meta' },
            [item.brand, item.dataType].filter(Boolean).join(' · '),
          ),
        ),
        el(
          'span',
          { class: 'food-kcal' },
          ui.fmtKcal(item.food.values.calories),
          el('span', { class: 'food-meta' }, ' cal/100 g'),
        ),
      ),
    );
  };

  const run = async () => {
    const query = input.value.trim();
    paintAiRow(query);
    if (!query) {
      results.replaceChildren();
      return;
    }
    if (!apiKey) {
      ui.replace(
        results,
        el(
          'p',
          { class: 'hint' },
          'To search the food database too, add a free USDA key in ',
          el('a', { href: '#/settings' }, 'Settings'),
          '.',
        ),
      );
      return;
    }
    const id = ++state.requestId;
    ui.replace(results, el('p', { class: 'subtle center' }, 'Searching…'));
    try {
      const foods = await usda.searchFoods(query, apiKey, state.filter);
      if (id !== state.requestId) return;
      ui.replace(
        results,
        foods.length
          ? el('ul', { class: 'food-list' }, foods.map(resultRow))
          : el(
              'p',
              { class: 'subtle' },
              `No database matches for “${query}”. Try fewer words, ` +
                'switch between Generic and Branded, or use the AI estimate.',
            ),
      );
    } catch (err) {
      if (id !== state.requestId) return;
      const needsKey =
        err instanceof errors.ApiError &&
        (err.kind === 'missing-key' || err.kind === 'invalid-key');
      ui.replace(
        results,
        ui.notice(
          err instanceof errors.ApiError ? err.message : 'Search failed.',
          'error',
          needsKey
            ? el(
                'a',
                { class: 'button secondary', href: '#/settings' },
                'Open Settings',
              )
            : null,
        ),
      );
    }
  };

  ui.mount(
    root,
    ui.pageHeader('Search', {
      action: ui.headerAction('Cancel', `#/add?date=${date}&meal=${meal}`),
    }),
    el(
      'form',
      {
        role: 'search',
        onsubmit: (e) => {
          e.preventDefault();
          input.blur();
          run();
        },
      },
      input,
    ),
    aiRow,
    apiKey
      ? ui.segmented(
          'filter',
          [
            ['generic', 'Generic'],
            ['branded', 'Branded'],
          ],
          state.filter,
          (value) => {
            state.filter = value;
            run();
          },
        )
      : null,
    results,
  );
  run();
}
