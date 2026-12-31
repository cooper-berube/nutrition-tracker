/** Today tab: the daily dashboard. */

import * as db from '../db.js';
import * as draft from '../draft.js';
import * as dates from '../lib/dates.js';
import * as nutrition from '../lib/nutrition.js';
import * as prefs from '../prefs.js';
import * as ui from '../ui/components.js';

const { el } = ui;

/** The tab this view belongs to. */
export const tab = 'today';

/**
 * Render the dashboard for the date in the `date` query parameter.
 *
 * @param root - Container element.
 * @param route - `{ params }` from the router.
 */
export async function render(root, { params }) {
  const today = dates.todayKey();
  const requested = params.get('date');
  const date = dates.isValidKey(requested) ? requested : today;
  const [entries, goals] = await Promise.all([
    db.listEntries(date),
    prefs.getGoals(),
  ]);
  const sums = nutrition.sumNutrients(entries.map((e) => e.nutrients));

  ui.mount(
    root,
    dateHeader(date, today),
    backToToday(date, today),
    caloriesCard(sums, goals),
    macrosCard(sums, goals),
    mealsList(entries, date),
    el(
      'a',
      {
        class: 'button primary add-fab',
        href: `#/add?date=${date}&meal=${draft.mealForTime()}`,
      },
      ui.icon('plus'),
      'Add food',
    ),
  );
}

function dateHeader(date, today) {
  const picker = el('input', {
    type: 'date',
    class: 'date-overlay',
    value: date,
    'aria-label': 'Choose date',
    onchange: (e) => {
      if (dates.isValidKey(e.target.value)) {
        location.hash = `#/today?date=${e.target.value}`;
      }
    },
  });
  return el(
    'header',
    { class: 'page-header date-header' },
    el(
      'a',
      {
        class: 'icon-button',
        href: `#/today?date=${dates.addDays(date, -1)}`,
        'aria-label': 'Previous day',
      },
      ui.icon('back'),
    ),
    el(
      'div',
      { class: 'date-title' },
      el('h1', null, dates.labelForKey(date, today)),
      picker,
    ),
    el(
      'a',
      {
        class: 'icon-button',
        href: `#/today?date=${dates.addDays(date, 1)}`,
        'aria-label': 'Next day',
      },
      ui.icon('next'),
    ),
  );
}

function backToToday(date, today) {
  if (date === today) return null;
  return el(
    'p',
    { class: 'center' },
    el('a', { class: 'chip', href: '#/today' }, 'Back to today'),
  );
}

function caloriesCard({ totals, unknown }, goals) {
  const eaten = totals.calories;
  const goal = goals.calories;
  const remaining = goal ? goal - eaten : null;
  const over = remaining !== null && remaining < 0;
  return el(
    'section',
    { class: 'card hero', 'aria-label': 'Calories' },
    goal
      ? [
          el(
            'p',
            { class: over ? 'hero-number over' : 'hero-number' },
            ui.fmtKcal(Math.abs(remaining)),
          ),
          el(
            'p',
            { class: 'hero-label' },
            over ? 'kcal over' : 'kcal remaining',
          ),
          ui.progressBar(eaten, goal),
          el(
            'p',
            { class: 'hero-sub' },
            `${ui.fmtKcal(eaten)} eaten · ${ui.fmtKcal(goal)} goal`,
          ),
        ]
      : [
          el('p', { class: 'hero-number' }, ui.fmtKcal(eaten)),
          el('p', { class: 'hero-label' }, 'kcal eaten'),
          el('a', { class: 'link', href: '#/goals' }, 'Set a calorie goal'),
        ],
    unknown.calories
      ? el(
          'p',
          { class: 'hint' },
          `${unknown.calories} item${unknown.calories > 1 ? 's' : ''} ` +
            'with unknown calories not counted',
        )
      : null,
  );
}

function macrosCard({ totals, unknown }, goals) {
  const rows = [
    ['protein', 'Protein'],
    ['carbs', 'Carbs'],
    ['fat', 'Fat'],
  ];
  return el(
    'section',
    { class: 'card macros', 'aria-label': 'Macros' },
    rows.map(([key, label]) =>
      el(
        'div',
        { class: 'macro' },
        el(
          'div',
          { class: 'macro-head' },
          el('span', { class: 'macro-name' }, label),
          el(
            'span',
            { class: 'macro-value' },
            ui.fmtGrams(totals[key]),
            goals[key] ? ` / ${goals[key]}` : '',
            ' g',
            unknown[key] ? el('span', { class: 'unknown-mark' }, ' +?') : null,
          ),
        ),
        ui.progressBar(totals[key], goals[key]),
      ),
    ),
  );
}

function mealsList(entries, date) {
  return el(
    'div',
    { class: 'meals' },
    draft.MEALS.map(([meal, label]) => {
      const items = entries.filter((e) => e.meal === meal);
      const { totals, unknown } = nutrition.sumNutrients(
        items.map((e) => e.nutrients),
      );
      return el(
        'section',
        { class: 'card meal', 'aria-label': label },
        el(
          'div',
          { class: 'meal-head' },
          el('h2', null, label),
          el(
            'span',
            { class: 'meal-kcal' },
            mealKcalText(items.length, totals.calories, unknown.calories),
          ),
          el(
            'a',
            {
              class: 'icon-button accent',
              href: `#/add?date=${date}&meal=${meal}`,
              'aria-label': `Add to ${label}`,
            },
            ui.icon('plus'),
          ),
        ),
        items.length
          ? el('ul', { class: 'entry-list' }, items.map(entryRow))
          : null,
      );
    }),
  );
}

function mealKcalText(count, kcal, unknownCount) {
  if (count === 0) return '';
  if (unknownCount === count) return '? kcal';
  return `${ui.fmtKcal(kcal)}${unknownCount ? '+' : ''} kcal`;
}

function entryRow(entry) {
  const n = entry.nutrients;
  const grams = nutrition.gramsFor(entry.food, entry.amount);
  const amountText =
    entry.amount.unit === 'g'
      ? `${ui.fmtNumber(entry.amount.value)} g`
      : `${ui.fmtNumber(entry.amount.value, 2)} serving` +
        `${entry.amount.value === 1 ? '' : 's'}` +
        (grams ? ` (${Math.round(grams)} g)` : '');
  return el(
    'li',
    null,
    el(
      'a',
      { class: 'entry', href: `#/entry/${entry.id}` },
      el(
        'div',
        { class: 'entry-main' },
        el('span', { class: 'entry-name' }, entry.name),
        el(
          'span',
          { class: 'entry-meta' },
          amountText,
          entry.estimate ? ' · estimate' : '',
        ),
      ),
      el(
        'div',
        { class: 'entry-nums' },
        el('span', { class: 'entry-kcal' }, ui.fmtKcal(n.calories)),
        el(
          'span',
          { class: 'entry-macros' },
          `P ${ui.fmtGrams(n.protein)} · C ${ui.fmtGrams(n.carbs)} · ` +
            `F ${ui.fmtGrams(n.fat)}`,
        ),
      ),
    ),
  );
}
