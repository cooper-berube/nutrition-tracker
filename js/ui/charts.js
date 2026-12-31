/**
 * Small dependency-free SVG charts: line and bar, with a tap readout,
 * an optional goal line, a legend for 2+ series and a table view.
 */

import * as dates from '../lib/dates.js';
import * as stats from '../lib/stats.js';
import * as ui from './components.js';

const { el } = ui;
const SVG_NS = 'http://www.w3.org/2000/svg';
const W = 360;
const H = 190;
const M = { top: 12, right: 10, bottom: 24, left: 42 };

/** Validated categorical colors, in fixed order (see README). */
export const SERIES_COLORS = ['#257de0', '#f47230', '#00b894'];

function svg(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function text(x, y, content, attrs = {}) {
  const t = svg('text', { x, y, ...attrs });
  t.textContent = content;
  return t;
}

/** Path for a bar with 4px rounded top corners, flat on the baseline. */
function barPath(x, y, w, h) {
  const r = Math.min(4, w / 2, h);
  return (
    `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}` +
    `H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
  );
}

/**
 * Build a chart figure.
 *
 * @param opts - Chart options.
 * @param opts.title - Chart heading.
 * @param opts.keys - Date keys along the x axis, oldest first.
 * @param opts.series - `[{ name, color, values }]`; values align with keys
 *     and may be null for no data.
 * @param opts.type - 'line' or 'bar'.
 * @param opts.format - Formats a value with its unit for labels.
 * @param opts.goal - Optional goal value drawn as a dashed line.
 * @param opts.zeroBased - Start the y axis at zero (bars always do).
 * @param opts.connectGaps - Join line points across days with no data.
 * @param opts.summary - Text shown in the readout when nothing is tapped.
 * @param opts.empty - Message when there is no data at all.
 * @returns The figure element.
 */
export function chart(opts) {
  const {
    title,
    keys,
    series,
    type = 'line',
    format = (v) => String(Math.round(v)),
    goal = null,
    zeroBased = type === 'bar',
    connectGaps = false,
    summary = '',
    empty = 'No data in this range yet.',
  } = opts;

  const all = series.flatMap((s) => s.values).filter((v) => v !== null);
  const figure = el(
    'figure',
    { class: 'chart card-white' },
    el('figcaption', { class: 'chart-title' }, title),
  );
  if (all.length === 0) {
    figure.append(el('p', { class: 'subtle chart-empty' }, empty));
    return figure;
  }

  const lo = zeroBased ? 0 : Math.min(...all, goal ?? Infinity);
  const hi = Math.max(...all, goal ?? -Infinity);
  const scale = stats.niceScale(lo, hi, 4);
  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const n = keys.length;
  const slot = pw / n;
  const xAt = (i) => M.left + slot * (i + 0.5);
  const yAt = (v) =>
    M.top + ph - ((v - scale.min) / (scale.max - scale.min)) * ph;

  const root = svg('svg', {
    viewBox: `0 0 ${W} ${H}`,
    class: 'chart-svg',
    role: 'img',
    'aria-label': `${title} chart. Values are in the table below.`,
  });

  // Grid and y labels: recessive.
  for (const t of scale.ticks) {
    const y = yAt(t);
    root.append(
      svg('line', { x1: M.left, x2: W - M.right, y1: y, y2: y, class: 'grid' }),
      text(M.left - 6, y + 4, format(t, true), {
        class: 'axis',
        'text-anchor': 'end',
      }),
    );
  }
  // X labels: first, middle and last day.
  const labelIdx = n <= 2 ? [0, n - 1] : [0, Math.floor((n - 1) / 2), n - 1];
  for (const i of new Set(labelIdx)) {
    const anchor = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
    const x = i === 0 ? M.left : i === n - 1 ? W - M.right : xAt(i);
    root.append(
      text(x, H - 6, dates.shortLabel(keys[i]), {
        class: 'axis',
        'text-anchor': anchor,
      }),
    );
  }

  if (type === 'bar') {
    const s = series[0];
    const bw = Math.max(1, slot - 2);
    s.values.forEach((v, i) => {
      if (v === null) return;
      const y = yAt(v);
      root.append(
        svg('path', {
          d: barPath(xAt(i) - bw / 2, y, bw, M.top + ph - y),
          fill: s.color,
        }),
      );
    });
  } else {
    for (const s of series) {
      let d = '';
      let pen = false;
      s.values.forEach((v, i) => {
        if (v === null) {
          if (!connectGaps) pen = false;
          return;
        }
        d += `${pen ? 'L' : 'M'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`;
        pen = true;
      });
      root.append(svg('path', { d, class: 'series-line', stroke: s.color }));
      const known = s.values.filter((v) => v !== null).length;
      if (known <= 31) {
        s.values.forEach((v, i) => {
          if (v === null) return;
          root.append(
            svg('circle', {
              cx: xAt(i),
              cy: yAt(v),
              r: 4,
              fill: s.color,
              class: 'series-dot',
            }),
          );
        });
      }
    }
  }

  // Drawn after the marks so the goal stays visible over bars.
  if (goal !== null) {
    const y = yAt(goal);
    root.append(
      svg('line', {
        x1: M.left,
        x2: W - M.right,
        y1: y,
        y2: y,
        class: 'goal-line',
      }),
      text(M.left + 4, y - 4, 'Goal', { class: 'axis goal-label' }),
    );
  }

  // Tap / hover readout with a crosshair.
  const readout = el(
    'p',
    { class: 'chart-readout', 'aria-live': 'polite' },
    summary,
  );
  const cross = svg('line', {
    y1: M.top,
    y2: M.top + ph,
    class: 'crosshair',
    visibility: 'hidden',
  });
  const hit = svg('rect', {
    x: M.left,
    y: M.top,
    width: pw,
    height: ph,
    fill: 'transparent',
  });
  root.append(cross, hit);
  const show = (evt) => {
    const rect = root.getBoundingClientRect();
    const x = ((evt.clientX - rect.left) * W) / rect.width;
    const i = Math.max(0, Math.min(n - 1, Math.floor((x - M.left) / slot)));
    cross.setAttribute('x1', xAt(i));
    cross.setAttribute('x2', xAt(i));
    cross.setAttribute('visibility', 'visible');
    const parts = series.map((s) => {
      const v = s.values[i];
      const value = v === null ? 'no data' : format(v);
      return series.length > 1 ? `${s.name} ${value}` : value;
    });
    const day = dates.labelForKey(keys[i]);
    readout.textContent = `${day}: ${parts.join(' · ')}`;
  };
  hit.addEventListener('pointerdown', show);
  hit.addEventListener('pointermove', show);
  hit.addEventListener('pointerleave', () => {
    cross.setAttribute('visibility', 'hidden');
    readout.textContent = summary;
  });

  ui.mount(
    figure,
    series.length > 1 ? legend(series) : null,
    readout,
    root,
    tableView(keys, series, format),
  );
  return figure;
}

function legend(series) {
  return el(
    'ul',
    { class: 'legend' },
    series.map((s) =>
      el(
        'li',
        null,
        el('span', {
          class: 'swatch',
          style: { background: s.color },
          'aria-hidden': 'true',
        }),
        s.name,
      ),
    ),
  );
}

function tableView(keys, series, format) {
  const rows = [];
  for (let i = keys.length - 1; i >= 0; i -= 1) {
    if (series.every((s) => s.values[i] === null)) continue;
    rows.push(
      el(
        'tr',
        null,
        el('th', { scope: 'row' }, dates.labelForKey(keys[i])),
        series.map((s) =>
          el('td', null, s.values[i] === null ? '–' : format(s.values[i])),
        ),
      ),
    );
  }
  return el(
    'details',
    { class: 'chart-table' },
    el('summary', null, 'Show table'),
    el(
      'table',
      null,
      el(
        'thead',
        null,
        el(
          'tr',
          null,
          el('th', { scope: 'col' }, 'Day'),
          series.map((s) => el('th', { scope: 'col' }, s.name)),
        ),
      ),
      el('tbody', null, rows),
    ),
  );
}
