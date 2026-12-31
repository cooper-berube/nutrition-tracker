/** Today tab: the daily dashboard. */

import * as db from '../db.js';
import * as draft from '../draft.js';
import * as backup from '../lib/backup.js';
import * as dates from '../lib/dates.js';
import * as nutrition from '../lib/nutrition.js';
import * as stats from '../lib/stats.js';
import * as units from '../lib/units.js';
import * as prefs from '../prefs.js';
import * as ui from '../ui/components.js';

const { el } = ui;
const SVG_NS = 'http://www.w3.org/2000/svg';

/** The tab this view belongs to. */
export const tab = 'today';

/** Water added by the + button first, then the extra sheet sizes. */
const WATER_STEPS = { oz: [8, 12, 16], ml: [250, 350, 500] };

/**
 * Render the dashboard for the date in the `date` query parameter.
 *
 * @param root - Container element.
 * @param route - `{ params }` from the router.
 * @returns A cleanup function for the swipe listeners.
 */
export async function render(root, { params }) {
  const today = dates.todayKey();
  const requested = params.get('date');
  const date = dates.isValidKey(requested) ? requested : today;
  const [entries, goals, settings, remind] = await Promise.all([
    db.listEntries(date),
    prefs.getGoals(),
    prefs.getSettings(),
    shouldRemind(),
  ]);
  const sums = nutrition.sumNutrients(entries.map((e) => e.nutrients));

  ui.mount(
    root,
    header(date, today),
    remind
      ? ui.notice(
          "You haven't exported a backup in 14 days. Your diary is stored " +
            'only on this device.',
          'warn',
          el(
            'a',
            { class: 'button secondary', href: '#/settings' },
            'Back up in Settings',
          ),
        )
      : null,
    ring(sums, goals),
    macros(sums, goals, entries.length),
    await waterRow(date, goals.waterMl, settings.waterUnit),
    mealList(entries, date),
    el(
      'a',
      {
        class: 'button primary add-button',
        href: `#/add?date=${date}&meal=${draft.mealForTime()}`,
      },
      'Add food',
    ),
  );
  return enableSwipe(root, date);
}

async function shouldRemind() {
  const [lastExport, firstUse, anyEntry] = await Promise.all([
    db.getMeta('lastExport'),
    db.getMeta('firstUse'),
    db.hasAnyEntry(),
  ]);
  return backup.needsBackupReminder({
    lastExport,
    firstUse,
    hasData: anyEntry,
    now: Date.now(),
  });
}

function header(date, today) {
  const isToday = date === today;
  const picker = el('input', {
    type: 'date',
    class: 'date-overlay',
    value: date,
    'aria-label': 'Choose a day',
    onchange: (e) => {
      if (dates.isValidKey(e.target.value)) {
        location.hash = `#/today?date=${e.target.value}`;
      }
    },
  });
  const shortDate = dates.fromKey(date).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return el(
    'header',
    { class: 'page-header' },
    el(
      'div',
      { class: 'title-row' },
      el('h1', null, isToday ? 'Today' : dates.labelForKey(date, today)),
      el(
        'div',
        { class: 'date-picker' },
        el('span', { class: 'header-date' }, isToday ? shortDate : 'Change'),
        picker,
      ),
    ),
    isToday
      ? null
      : el('a', { class: 'link small', href: '#/today' }, 'Back to today'),
  );
}

function svg(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function ring({ totals, unknown }, goals) {
  const eaten = totals.calories;
  const goal = goals.calories;
  const R = 104;
  const C = 2 * Math.PI * R;
  const pct = goal ? Math.min(1, eaten / goal) : 0;
  const over = goal ? eaten > goal : false;
  const gauge = svg('svg', {
    viewBox: '0 0 240 240',
    class: 'ring-svg',
    'aria-hidden': 'true',
  });
  gauge.append(
    svg('circle', { cx: 120, cy: 120, r: R, class: 'ring-track' }),
    svg('circle', {
      cx: 120,
      cy: 120,
      r: R,
      class: over ? 'ring-fill over' : 'ring-fill',
      'stroke-dasharray': `${(C * pct).toFixed(1)} ${C.toFixed(1)}`,
      transform: 'rotate(-90 120 120)',
    }),
  );
  let big;
  let label;
  let sub;
  if (!goal) {
    big = ui.fmtKcal(eaten);
    label = 'calories eaten';
    sub = el('a', { class: 'link small', href: '#/goals' }, 'Set a goal');
  } else {
    big = ui.fmtKcal(Math.abs(goal - eaten));
    label = over ? 'calories over' : 'calories left';
    sub = `${ui.fmtKcal(eaten)} of ${ui.fmtKcal(goal)}`;
  }
  return el(
    'section',
    { class: 'ring', 'aria-label': 'Calories' },
    el(
      'div',
      { class: 'ring-box' },
      gauge,
      el(
        'div',
        { class: 'ring-center' },
        el('p', { class: over ? 'ring-number over' : 'ring-number' }, big),
        el('p', { class: 'ring-label' }, label),
        el('p', { class: 'ring-sub' }, sub),
      ),
    ),
    unknown.calories
      ? el(
          'p',
          { class: 'hint center' },
          `${unknown.calories} item${unknown.calories > 1 ? 's' : ''} ` +
            'with unknown calories not counted',
        )
      : null,
  );
}

function macros({ totals, unknown }, goals, count) {
  const rows = [
    ['protein', 'Protein'],
    ['carbs', 'Carbs'],
    ['fat', 'Fat'],
  ];
  return el(
    'section',
    { class: 'macro-row', 'aria-label': 'Macros' },
    rows.map(([key, label]) =>
      el(
        'div',
        { class: 'macro' },
        el('span', { class: 'macro-name' }, label),
        ui.progressBar(totals[key], goals[key]),
        el(
          'span',
          { class: 'macro-value' },
          // Unknown for every entry: show a dash, not a misleading 0.
          count && unknown[key] === count ? '–' : ui.fmtGrams(totals[key]),
          goals[key] ? ` / ${goals[key]}` : '',
          ' g',
          unknown[key] && unknown[key] < count
            ? el('span', { class: 'unknown-mark' }, ' +?')
            : null,
        ),
      ),
    ),
  );
}

/**
 * Build the water row. + adds the usual amount with Undo; tapping the row
 * opens a sheet with other amounts and undo.
 *
 * @param date - The day shown.
 * @param goalMl - Daily goal in millilitres, or null.
 * @param unit - 'oz' or 'ml'.
 * @returns The row element.
 */
async function waterRow(date, goalMl, unit) {
  const row = el('section', { class: 'water-row', 'aria-label': 'Water' });
  const label = unit === 'oz' ? 'fl oz' : 'ml';
  const show = (ml) => ui.fmtNumber(units.fromMl(ml, unit), 0);
  const summary = (ml) =>
    `${show(ml)}${goalMl ? ` of ${show(goalMl)}` : ''} ${label}`;
  let total = 0;

  const add = async (amount) => {
    const record = {
      id: crypto.randomUUID(),
      date,
      ml: Math.round(units.toMl(amount, unit) * 10) / 10,
      createdAt: Date.now(),
    };
    await db.putOne('water', record);
    await refresh();
    ui.toast(`Added ${amount} ${label} of water`, {
      actionLabel: 'Undo',
      onAction: async () => {
        await db.deleteOne('water', record.id);
        await refresh();
      },
    });
  };

  const undoLast = async () => {
    const records = await db.getByDate('water', date);
    const last = records.sort((a, b) => b.createdAt - a.createdAt)[0];
    if (!last) return;
    await db.deleteOne('water', last.id);
    await refresh();
    ui.toast(`Removed ${show(last.ml)} ${label}`);
  };

  const openWaterSheet = () => {
    const figure = el('p', { class: 'sheet-figure' }, summary(total));
    const after = (fn) => async () => {
      await fn();
      figure.textContent = summary(total);
    };
    ui.openSheet('Water', [
      figure,
      el(
        'div',
        { class: 'water-buttons' },
        WATER_STEPS[unit].map((n) =>
          el(
            'button',
            {
              type: 'button',
              class: 'button secondary',
              onclick: after(() => add(n)),
            },
            `+${n} ${label}`,
          ),
        ),
      ),
      el(
        'button',
        { type: 'button', class: 'button secondary', onclick: after(undoLast) },
        'Undo last',
      ),
      goalMl
        ? null
        : el('a', { class: 'link', href: '#/goals' }, 'Set a water goal'),
    ]);
  };

  const refresh = async () => {
    total = stats.totalWater(await db.getByDate('water', date));
    ui.replace(
      row,
      el(
        'button',
        {
          type: 'button',
          class: 'water-main',
          onclick: openWaterSheet,
        },
        el('strong', null, 'Water'),
        el('span', { class: 'water-amount' }, ` ${summary(total)}`),
      ),
      el(
        'button',
        {
          type: 'button',
          class: 'plus-button',
          'aria-label': `Add ${WATER_STEPS[unit][0]} ${label} of water`,
          onclick: () => add(WATER_STEPS[unit][0]),
        },
        ui.icon('plus'),
      ),
    );
  };
  await refresh();
  return row;
}

function mealList(entries, date) {
  return el(
    'ul',
    { class: 'meal-list', 'aria-label': 'Meals' },
    draft.MEALS.map(([meal, label]) => {
      const items = entries.filter((e) => e.meal === meal);
      const { totals, unknown } = nutrition.sumNutrients(
        items.map((e) => e.nutrients),
      );
      let value = 'Not logged';
      if (items.length) {
        value =
          unknown.calories === items.length
            ? '?'
            : `${ui.fmtKcal(totals.calories)}${unknown.calories ? '+' : ''}`;
      }
      return el(
        'li',
        null,
        el(
          'a',
          { class: 'meal-row', href: `#/meal/${meal}?date=${date}` },
          el('span', null, label),
          el(
            'span',
            { class: items.length ? 'meal-kcal' : 'meal-empty' },
            value,
            items.length ? el('span', { class: 'sr-only' }, ' calories') : null,
          ),
        ),
      );
    }),
  );
}

/**
 * Change day with a horizontal swipe on the dashboard.
 *
 * @param root - The page element.
 * @param date - The day shown.
 * @returns A function that removes the listeners.
 */
function enableSwipe(root, date) {
  let start = null;
  const onStart = (e) => {
    start =
      e.touches.length === 1
        ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
        : null;
  };
  const onEnd = (e) => {
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    start = null;
    // Mostly horizontal and long enough, so scrolling isn't mistaken.
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
    location.hash = `#/today?date=${dates.addDays(date, dx < 0 ? 1 : -1)}`;
  };
  root.addEventListener('touchstart', onStart, { passive: true });
  root.addEventListener('touchend', onEnd, { passive: true });
  return () => {
    root.removeEventListener('touchstart', onStart);
    root.removeEventListener('touchend', onEnd);
  };
}
