/** Meal screen: the foods logged in one meal on one day. */

import * as db from '../db.js';
import * as draft from '../draft.js';
import * as dates from '../lib/dates.js';
import * as nutrition from '../lib/nutrition.js';
import * as ui from '../ui/components.js';

const { el } = ui;

/** The tab this view belongs to. */
export const tab = 'today';

/**
 * Render the meal screen.
 *
 * @param root - Container element.
 * @param route - `{ arg, params }`: arg is the meal key; params has `date`.
 */
export async function render(root, { arg, params }) {
  if (!draft.isMeal(arg)) {
    location.replace('#/today');
    return;
  }
  const meal = arg;
  const label = draft.MEALS.find(([key]) => key === meal)[1];
  const date = dates.isValidKey(params.get('date'))
    ? params.get('date')
    : dates.todayKey();
  const entries = (await db.listEntries(date)).filter((e) => e.meal === meal);
  const { totals, unknown } = nutrition.sumNutrients(
    entries.map((e) => e.nutrients),
  );
  const back = `#/today?date=${date}`;
  const part = (key, name) =>
    unknown[key] === entries.length
      ? `${name} unknown`
      : `${name} ${ui.fmtGrams(totals[key])}${unknown[key] ? '+' : ''} g`;

  ui.mount(
    root,
    ui.pageHeader(label, { action: ui.headerAction('Done', back) }),
    el('p', { class: 'subtle' }, dates.labelForKey(date)),
    entries.length
      ? [
          el(
            'div',
            { class: 'summary' },
            el(
              'p',
              { class: 'summary-number' },
              unknown.calories === entries.length
                ? '?'
                : ui.fmtKcal(totals.calories),
              unknown.calories && unknown.calories < entries.length ? '+' : '',
              el('span', { class: 'summary-unit' }, ' calories'),
            ),
            el(
              'p',
              { class: 'subtle' },
              [
                part('protein', 'Protein'),
                part('carbs', 'carbs'),
                part('fat', 'fat'),
              ].join(', '),
            ),
          ),
          el('ul', { class: 'food-list' }, entries.map(entryRow)),
        ]
      : el('p', { class: 'empty-state' }, `Nothing logged for ${label} yet.`),
    el(
      'a',
      {
        class: 'button primary',
        href: `#/add?date=${date}&meal=${meal}`,
      },
      `Add to ${label.toLowerCase()}`,
    ),
  );
}

function entryRow(entry) {
  const grams = nutrition.gramsFor(entry.food, entry.amount);
  const amount =
    entry.amount.unit === 'g'
      ? `${ui.fmtNumber(entry.amount.value, 0)} g`
      : `${ui.fmtNumber(entry.amount.value, 2)} serving` +
        `${entry.amount.value === 1 ? '' : 's'}` +
        (grams ? ` (${Math.round(grams)} g)` : '');
  return el(
    'li',
    null,
    el(
      'a',
      { class: 'food-row', href: `#/entry/${encodeURIComponent(entry.id)}` },
      el(
        'span',
        { class: 'food-main' },
        el('span', { class: 'food-name' }, entry.name),
        el(
          'span',
          { class: 'food-meta' },
          amount,
          entry.estimate ? ' · estimate' : '',
        ),
      ),
      el(
        'span',
        { class: 'food-kcal' },
        ui.fmtKcal(entry.nutrients.calories),
        el('span', { class: 'food-meta' }, ' cal'),
      ),
    ),
  );
}
