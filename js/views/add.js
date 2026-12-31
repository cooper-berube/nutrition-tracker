/** Add screen: choose the meal and a logging method. */

import * as draft from '../draft.js';
import * as dates from '../lib/dates.js';
import * as ui from '../ui/components.js';

const { el } = ui;

/** The tab this view belongs to. */
export const tab = 'today';

/**
 * Logging methods. Each `start` either navigates to its own screen or
 * builds a draft and opens review.
 */
const METHODS = [
  {
    id: 'photo',
    icon: 'camera',
    title: 'Meal photo',
    detail: 'AI estimate from a picture of your food',
    start: ({ date, meal }) => {
      location.hash = `#/ai?mode=photo&date=${date}&meal=${meal}`;
    },
  },
  {
    id: 'text',
    icon: 'text',
    title: 'Describe a meal',
    detail: 'AI estimate from a few words, like “two eggs and toast”',
    start: ({ date, meal }) => {
      location.hash = `#/ai?mode=text&date=${date}&meal=${meal}`;
    },
  },
  {
    id: 'barcode',
    icon: 'barcode',
    title: 'Scan barcode',
    detail: 'Look up a packaged food in Open Food Facts',
    start: ({ date, meal }) => {
      location.hash = `#/scan?date=${date}&meal=${meal}`;
    },
  },
  {
    id: 'search',
    icon: 'search',
    title: 'Search foods',
    detail: 'Search USDA FoodData Central',
    start: ({ date, meal }) => {
      location.hash = `#/search?date=${date}&meal=${meal}`;
    },
  },
  {
    id: 'manual',
    icon: 'edit',
    title: 'Manual entry',
    detail: 'Type the name, calories and macros yourself',
    start: ({ date, meal }) => {
      draft.setDraft({
        date,
        meal,
        items: [draft.makeItem({ source: 'manual' })],
      });
      location.hash = '#/review';
    },
  },
];

/**
 * Render the add screen.
 *
 * @param root - Container element.
 * @param route - `{ params }` with `date` and `meal`.
 */
export async function render(root, { params }) {
  const date = dates.isValidKey(params.get('date'))
    ? params.get('date')
    : dates.todayKey();
  const state = {
    date,
    meal: draft.isMeal(params.get('meal'))
      ? params.get('meal')
      : draft.mealForTime(),
  };
  ui.mount(
    root,
    ui.pageHeader('Add food', { back: `#/today?date=${date}` }),
    el('p', { class: 'subtle center' }, dates.labelForKey(date)),
    ui.segmented('meal', draft.MEALS, state.meal, (meal) => {
      state.meal = meal;
    }),
    el(
      'ul',
      { class: 'method-list' },
      METHODS.map((m) =>
        el(
          'li',
          null,
          el(
            'button',
            {
              type: 'button',
              class: 'method',
              onclick: () => m.start({ ...state }),
            },
            el('span', { class: 'method-icon' }, ui.icon(m.icon)),
            el(
              'span',
              { class: 'method-text' },
              el('span', { class: 'method-title' }, m.title),
              el('span', { class: 'method-detail' }, m.detail),
            ),
          ),
        ),
      ),
    ),
  );
}
