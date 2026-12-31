/** Food search screen backed by USDA FoodData Central. */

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
 * @param route - `{ params }` with `date`, `meal` and optional `q`.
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
    autocapitalize: 'off',
    placeholder: 'e.g. banana, greek yogurt',
    'aria-label': 'Search foods',
    value: params.get('q') ?? '',
  });
  const results = el('div', { 'aria-live': 'polite' });

  const manualButton = (label = 'Enter manually') =>
    el(
      'button',
      {
        type: 'button',
        class: 'button secondary',
        onclick: () => {
          draft.setDraft({
            date,
            meal,
            items: [
              draft.makeItem({ source: 'manual', name: input.value.trim() }),
            ],
          });
          location.hash = '#/review';
        },
      },
      label,
    );

  const run = async () => {
    const query = input.value.trim();
    // Without a key, the notice at the top already explains what to do.
    if (!query || !apiKey) return;
    const id = ++state.requestId;
    results.replaceChildren(
      el('p', { class: 'subtle center' }, 'Searching…'),
    );
    try {
      const foods = await usda.searchFoods(query, apiKey, state.filter);
      if (id !== state.requestId) return;
      results.replaceChildren(
        foods.length
          ? el('ul', { class: 'result-list' }, foods.map(resultRow))
          : ui.notice(
              `No matches for “${query}”. Try fewer words, or switch ` +
                'between Generic and Branded.',
              'info',
              manualButton(),
            ),
      );
    } catch (err) {
      if (id !== state.requestId) return;
      const message =
        err instanceof errors.ApiError ? err.message : 'Search failed.';
      const needsKey =
        err instanceof errors.ApiError &&
        (err.kind === 'missing-key' || err.kind === 'invalid-key');
      results.replaceChildren(
        ui.notice(
          message,
          'error',
          needsKey
            ? el(
                'a',
                { class: 'button secondary', href: '#/settings' },
                'Open Settings',
              )
            : null,
          manualButton(),
        ),
      );
    }
  };

  const resultRow = (item) => {
    const v = item.food.values;
    const serving = item.food.servingGrams;
    return el(
      'li',
      null,
      el(
        'button',
        {
          type: 'button',
          class: 'result',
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
          { class: 'result-main' },
          el('span', { class: 'result-name' }, item.name),
          el(
            'span',
            { class: 'result-meta' },
            [item.brand, item.dataType].filter(Boolean).join(' · '),
          ),
        ),
        el(
          'span',
          { class: 'result-nums' },
          el('span', { class: 'entry-kcal' }, `${ui.fmtKcal(v.calories)}`),
          el('span', { class: 'result-meta' }, 'kcal/100 g'),
        ),
      ),
    );
  };

  ui.mount(
    root,
    ui.pageHeader('Search foods', {
      back: `#/add?date=${date}&meal=${meal}`,
    }),
    apiKey
      ? null
      : ui.notice(
          'Food search needs a free USDA FoodData Central API key.',
          'warn',
          el(
            'a',
            { class: 'button secondary', href: '#/settings' },
            'Add key in Settings',
          ),
          manualButton('Enter manually instead'),
        ),
    el(
      'form',
      {
        class: 'inline-form',
        role: 'search',
        onsubmit: (e) => {
          e.preventDefault();
          input.blur();
          run();
        },
      },
      input,
      el('button', { type: 'submit', class: 'button primary' }, 'Search'),
    ),
    ui.segmented(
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
    ),
    results,
  );
  if (input.value) run();
  else setTimeout(() => input.focus(), 0);
}
