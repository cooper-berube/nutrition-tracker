/** Trends tab: weight log and charts for weight, calories and macros. */

import * as db from '../db.js';
import * as dates from '../lib/dates.js';
import * as stats from '../lib/stats.js';
import * as units from '../lib/units.js';
import * as prefs from '../prefs.js';
import * as charts from '../ui/charts.js';
import * as ui from '../ui/components.js';

const { el } = ui;

/** The tab this view belongs to. */
export const tab = 'trends';

const RANGES = [
  ['7', '7 days'],
  ['30', '30 days'],
  ['90', '90 days'],
];

/**
 * Render the trends screen.
 *
 * @param root - Container element.
 * @param route - `{ params }` with optional `range` (7, 30 or 90).
 */
export async function render(root, { params }) {
  const range = RANGES.some(([r]) => r === params.get('range'))
    ? params.get('range')
    : '7';
  const today = dates.todayKey();
  const keys = dates.lastNDays(today, Number(range));
  const [entries, weights, allWeights, settings, goals] = await Promise.all([
    db.getByDate('entries', keys[0], today),
    db.getByDate('weights', keys[0], today),
    db.getAll('weights'),
    prefs.getSettings(),
    prefs.getGoals(),
  ]);
  const unit = settings.weightUnit;
  const daily = stats.dailyTotals(entries, keys);

  ui.mount(
    root,
    ui.pageHeader('Trends'),
    ui.segmented('range', RANGES, range, (r) => {
      location.replace(`#/trends?range=${r}`);
    }),
    weightLogCard(allWeights, unit, range),
    weightChart(keys, weights, unit),
    caloriesChart(keys, daily, goals),
    macrosChart(keys, daily),
  );
}

function weightChart(keys, weights, unit) {
  const values = stats
    .weightPerDay(weights, keys)
    .map((kg) => (kg === null ? null : units.fromKg(kg, unit)));
  const known = values.filter((v) => v !== null);
  let summary = 'Tap the chart to see a day.';
  if (known.length >= 2) {
    const change = known.at(-1) - known[0];
    const sign = change > 0 ? '+' : change < 0 ? '−' : '±';
    summary =
      `Latest ${ui.fmtNumber(known.at(-1))} ${unit} · ` +
      `${sign}${ui.fmtNumber(Math.abs(change))} ${unit} over this range`;
  } else if (known.length === 1) {
    summary = `Latest ${ui.fmtNumber(known[0])} ${unit}`;
  }
  return charts.chart({
    title: `Weight (${unit})`,
    keys,
    series: [{ name: 'Weight', color: charts.SERIES_COLORS[0], values }],
    type: 'line',
    connectGaps: true,
    format: (v, axis) =>
      axis ? ui.fmtNumber(v) : `${ui.fmtNumber(v)} ${unit}`,
    summary,
    empty: 'Log your weight above to see a trend.',
  });
}

function caloriesChart(keys, daily, goals) {
  const values = daily.map((d) => d.totals?.calories ?? null);
  const logged = daily.filter((d) => d.count > 0);
  const avg = stats.mean(logged.map((d) => d.totals.calories));
  const summary =
    avg === null
      ? ''
      : `Average ${ui.fmtKcal(avg)} kcal on ${logged.length} logged ` +
        `day${logged.length === 1 ? '' : 's'}`;
  return charts.chart({
    title: 'Calories',
    keys,
    series: [{ name: 'Calories', color: charts.SERIES_COLORS[0], values }],
    type: 'bar',
    goal: goals.calories,
    format: (v, axis) => (axis ? ui.fmtKcal(v) : `${ui.fmtKcal(v)} kcal`),
    summary,
    empty: 'Log food to see calories over time.',
  });
}

function macrosChart(keys, daily) {
  const names = [
    ['protein', 'Protein'],
    ['carbs', 'Carbs'],
    ['fat', 'Fat'],
  ];
  const series = names.map(([key, name], i) => ({
    name,
    color: charts.SERIES_COLORS[i],
    values: daily.map((d) => d.totals?.[key] ?? null),
  }));
  const logged = daily.filter((d) => d.count > 0);
  const avg = names.map(([key, name]) => {
    const m = stats.mean(logged.map((d) => d.totals[key]));
    return `${name} ${ui.fmtGrams(m)} g`;
  });
  return charts.chart({
    title: 'Macros (g per day)',
    keys,
    series,
    type: 'line',
    zeroBased: true,
    format: (v, axis) => (axis ? ui.fmtGrams(v) : `${ui.fmtGrams(v)} g`),
    summary: logged.length ? `Averages: ${avg.join(' · ')}` : '',
    empty: 'Log food to see macros over time.',
  });
}

function sortRecent(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return b.createdAt - a.createdAt;
}

function weightLogCard(allWeights, unit, range) {
  const input = ui.numberInput({
    placeholder: unit === 'lb' ? 'e.g. 172.4' : 'e.g. 78.2',
    'aria-label': `Weight in ${unit}`,
  });
  const dateInput = el('input', {
    type: 'date',
    class: 'input',
    value: dates.todayKey(),
    max: dates.todayKey(),
    'aria-label': 'Date',
  });
  const error = el('div');
  const recent = [...allWeights].sort(sortRecent).slice(0, 5);

  const save = async (e) => {
    e.preventDefault();
    const v = ui.parseNumber(input.value);
    const kg = v > 0 ? units.toKg(v, unit) : null;
    if (!kg || kg < 20 || kg > 400) {
      error.replaceChildren(ui.notice(`Enter a weight in ${unit}.`, 'error'));
      return;
    }
    if (!dates.isValidKey(dateInput.value)) {
      error.replaceChildren(ui.notice('Choose a valid date.', 'error'));
      return;
    }
    await db.putOne('weights', {
      id: crypto.randomUUID(),
      date: dateInput.value,
      kg: Math.round(kg * 1000) / 1000,
      createdAt: Date.now(),
    });
    db.requestPersistence();
    ui.toast('Weight saved');
    rerender(range);
  };

  const deleteButton = (w) =>
    el(
      'button',
      {
        type: 'button',
        class: 'icon-button',
        'aria-label': `Delete weight for ${dates.labelForKey(w.date)}`,
        onclick: async () => {
          const ok = await ui.confirmSheet('Delete this weight?', {
            confirmLabel: 'Delete',
            destructive: true,
          });
          if (!ok) return;
          await db.deleteOne('weights', w.id);
          rerender(range);
        },
      },
      ui.icon('close'),
    );

  return el(
    'section',
    { class: 'card' },
    el('h2', null, 'Log weight'),
    el(
      'form',
      { class: 'weight-form', onsubmit: save },
      el('div', { class: 'with-unit' }, input, el('span', null, unit)),
      dateInput,
      el('button', { type: 'submit', class: 'button primary' }, 'Save'),
    ),
    error,
    recent.length
      ? el(
          'ul',
          { class: 'weight-list' },
          recent.map((w) =>
            el(
              'li',
              null,
              el('span', null, dates.labelForKey(w.date)),
              el(
                'span',
                { class: 'weight-value' },
                `${ui.fmtNumber(units.fromKg(w.kg, unit))} ${unit}`,
              ),
              deleteButton(w),
            ),
          ),
        )
      : null,
  );
}

function rerender(range) {
  // The same hash wouldn't fire hashchange, so add a nonce. replace()
  // keeps these reloads out of the back history.
  location.replace(`#/trends?range=${range}&t=${Date.now()}`);
}
