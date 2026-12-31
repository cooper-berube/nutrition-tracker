/** Trends tab: weight, calories and macros over 7, 30 or 90 days. */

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

/** Light blue for single-series charts, matching the app's accent. */
const ACCENT = '#8ccbf2';

const MACROS = [
  ['protein', 'protein'],
  ['carbs', 'carbs'],
  ['fat', 'fat'],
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
  const [entries, allWeights, settings, goals] = await Promise.all([
    db.getByDate('entries', keys[0], today),
    db.getAll('weights'),
    prefs.getSettings(),
    prefs.getGoals(),
  ]);
  const unit = settings.weightUnit;
  const daily = stats.dailyTotals(entries, keys);
  // Today is still in progress, so averages use finished days only.
  const fullDays = daily.filter((d, i) => d.count > 0 && keys[i] !== today);

  ui.mount(
    root,
    ui.pageHeader('Trends'),
    ui.segmented('range', RANGES, range, (r) => {
      location.replace(`#/trends?range=${r}`);
    }),
    weightSection(keys, allWeights, unit, range),
    caloriesSection(keys, daily, fullDays, goals, today),
    macrosSection(keys, daily, fullDays),
  );
}

function headline(label, value, detail, action = null) {
  return el(
    'div',
    { class: 'stat-head' },
    el(
      'div',
      null,
      el('span', { class: 'stat-label' }, label),
      el(
        'p',
        { class: 'stat-value' },
        value,
        detail ? el('span', { class: 'stat-detail' }, ` ${detail}`) : null,
      ),
    ),
    action,
  );
}

function sortRecent(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return b.createdAt - a.createdAt;
}

function weightSection(keys, allWeights, unit, range) {
  const inRange = allWeights.filter(
    (w) => w.date >= keys[0] && w.date <= keys.at(-1),
  );
  const values = stats
    .weightPerDay(inRange, keys)
    .map((kg) => (kg === null ? null : units.fromKg(kg, unit)));
  const latest = [...allWeights].sort(sortRecent)[0];
  const known = values.filter((v) => v !== null);
  let summary = '';
  if (known.length >= 2) {
    const change = known.at(-1) - known[0];
    const sign = change > 0 ? '+' : change < 0 ? '−' : '±';
    summary =
      `${sign}${ui.fmtNumber(Math.abs(change))} ${unit} over this range. ` +
      'Tap the chart to see a day.';
  }
  const logButton = el(
    'button',
    {
      type: 'button',
      class: 'pill-button',
      onclick: () => openWeightSheet(allWeights, unit, range),
    },
    'Log weight',
  );
  return charts.chart({
    title: `Weight (${unit})`,
    header: headline(
      'Weight',
      latest ? `${ui.fmtNumber(units.fromKg(latest.kg, unit))} ${unit}` : '–',
      latest && latest.date < keys[0] ? dates.labelForKey(latest.date) : '',
      logButton,
    ),
    plain: true,
    keys,
    series: [{ name: 'Weight', color: ACCENT, values }],
    type: 'line',
    connectGaps: true,
    yLabels: 'inside',
    // For a week the latest value label is enough, as in the design; longer
    // ranges need dates to read the spacing.
    dayLabels: keys.length <= 7 ? 'none' : 'ends',
    height: 150,
    dots: 'last',
    format: (v, axis) =>
      axis ? ui.fmtNumber(v) : `${ui.fmtNumber(v)} ${unit}`,
    summary,
    empty: 'Log your weight to see a trend.',
  });
}

function caloriesSection(keys, daily, fullDays, goals, today) {
  const values = daily.map((d) => d.totals?.calories ?? null);
  const known = fullDays.filter((d) => d.totals.calories !== null);
  const avg = stats.mean(known.map((d) => d.totals.calories));
  const n = known.length;
  const todayIndex = keys.indexOf(today);
  const notes = [];
  if (goals.calories) {
    notes.push(`Dashed line: ${ui.fmtKcal(goals.calories)} goal.`);
  }
  if (values[todayIndex] !== null) notes.push('Today is still in progress.');
  return charts.chart({
    title: 'Calories',
    header: headline(
      'Calories',
      avg === null ? '–' : ui.fmtKcal(avg),
      avg === null
        ? 'no full days logged yet'
        : `average for the ${n} full day${n === 1 ? '' : 's'}`,
    ),
    plain: true,
    keys,
    series: [{ name: 'Calories', color: ACCENT, values }],
    type: 'bar',
    goal: goals.calories,
    goalLabel: null,
    yLabels: 'none',
    grid: false,
    height: 160,
    dayLabels: keys.length <= 7 ? 'all' : 'ends',
    pendingIndex: todayIndex,
    format: (v, axis) => (axis ? ui.fmtKcal(v) : `${ui.fmtKcal(v)} kcal`),
    summary: notes.join(' '),
    empty: 'Log food to see calories over time.',
  });
}

function macrosSection(keys, daily, fullDays) {
  const averages = el(
    'div',
    { class: 'macro-averages' },
    MACROS.map(([key, name]) => {
      const m = stats.mean(fullDays.map((d) => d.totals[key]));
      return el(
        'div',
        null,
        el(
          'p',
          { class: 'avg-value' },
          m === null ? '–' : `${ui.fmtGrams(m)} g`,
        ),
        el('span', { class: 'subtle' }, name),
      );
    }),
  );
  const series = MACROS.map(([key, name], i) => ({
    name: name[0].toUpperCase() + name.slice(1),
    color: charts.SERIES_COLORS[i],
    values: daily.map((d) => d.totals?.[key] ?? null),
  }));
  return el(
    'section',
    { class: 'macro-section' },
    el('h2', { class: 'stat-label' }, 'Average macros'),
    averages,
    el(
      'details',
      { class: 'macro-chart' },
      el('summary', null, 'Show daily macros'),
      charts.chart({
        title: 'Macros (g per day)',
        plain: true,
        keys,
        series,
        type: 'line',
        zeroBased: true,
        format: (v, axis) => (axis ? ui.fmtGrams(v) : `${ui.fmtGrams(v)} g`),
        summary: 'Tap the chart to see a day.',
        empty: 'Log food to see macros over time.',
      }),
    ),
  );
}

/**
 * Open the weight sheet: a form to log a weight and the recent entries.
 *
 * @param allWeights - Every weight record.
 * @param unit - 'lb' or 'kg'.
 * @param range - The range shown, kept when the screen refreshes.
 */
function openWeightSheet(allWeights, unit, range) {
  const input = ui.numberInput({
    placeholder: unit === 'lb' ? '172.4' : '78.2',
    'aria-label': `Weight in ${unit}`,
  });
  const dateInput = el('input', {
    type: 'date',
    class: 'input',
    value: dates.todayKey(),
    max: dates.todayKey(),
    'aria-label': 'Date',
  });
  const error = el('div', { 'aria-live': 'polite' });
  const recent = [...allWeights].sort(sortRecent).slice(0, 5);
  let changed = false;
  let saving = false;
  let close = null;

  const save = async (e) => {
    e.preventDefault();
    // Ignore a second tap while the first save is still writing.
    if (saving) return;
    const v = ui.parseNumber(input.value);
    const kg = v > 0 ? units.toKg(v, unit) : null;
    if (!kg || kg < 20 || kg > 400) {
      ui.replace(error, ui.notice(`Enter a weight in ${unit}.`, 'error'));
      return;
    }
    if (!dates.isValidKey(dateInput.value)) {
      ui.replace(error, ui.notice('Choose a valid date.', 'error'));
      return;
    }
    saving = true;
    try {
      await db.putOne('weights', {
        id: crypto.randomUUID(),
        date: dateInput.value,
        kg: Math.round(kg * 1000) / 1000,
        createdAt: Date.now(),
      });
    } catch {
      saving = false;
      ui.replace(error, ui.notice('Saving failed. Try again.', 'error'));
      return;
    }
    db.requestPersistence();
    ui.toast('Weight saved');
    changed = true;
    close();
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
          changed = true;
          close();
        },
      },
      ui.icon('close'),
    );

  close = ui.openSheet(
    'Log weight',
    [
      el(
        'form',
        { class: 'weight-form', onsubmit: save },
        el('div', { class: 'with-unit' }, input, el('span', null, unit)),
        dateInput,
        el('button', { type: 'submit', class: 'button primary' }, 'Save'),
      ),
      error,
      recent.length
        ? [
            el('h3', { class: 'stat-label' }, 'Recent'),
            el(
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
            ),
          ]
        : null,
    ],
    {
      onClose: () => {
        // The same hash wouldn't fire hashchange, so add a nonce.
        if (!changed) return;
        location.replace(`#/trends?range=${range}&t=${Date.now()}`);
      },
    },
  );
}
