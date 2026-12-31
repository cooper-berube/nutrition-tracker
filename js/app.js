/**
 * App entry point: hash router and tab bar.
 *
 * Routes look like `#/name/arg?query`. Each view module exports
 * `render(root, { arg, params })` and a `tab` name for the tab bar.
 * `render` may return a cleanup function, called on the next navigation.
 */

import * as add from './views/add.js';
import * as ai from './views/ai.js';
import * as goals from './views/goals.js';
import * as meal from './views/meal.js';
import * as review from './views/review.js';
import * as scan from './views/scan.js';
import * as search from './views/search.js';
import * as settings from './views/settings.js';
import * as today from './views/today.js';
import * as trends from './views/trends.js';
import * as db from './db.js';
import * as dates from './lib/dates.js';
import * as ui from './ui/components.js';

const ROUTES = {
  today,
  add,
  ai,
  review,
  entry: review,
  meal,
  scan,
  search,
  goals,
  settings,
  trends,
};

let renderToken = 0;
let cleanup = null;
let renderedDay = dates.todayKey();

function safeDecode(part) {
  try {
    return decodeURIComponent(part);
  } catch {
    // A malformed escape such as a lone "%" would otherwise throw.
    return part;
  }
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const parts = path.split('/').filter(Boolean).map(safeDecode);
  return {
    name: parts[0] ?? 'today',
    arg: parts[1] ?? null,
    params: new URLSearchParams(query),
  };
}

function updateTabs(tab) {
  for (const link of document.querySelectorAll('.tabbar a')) {
    const active = link.dataset.tab === tab;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

async function renderRoute() {
  const token = ++renderToken;
  // Stop the previous view's side effects, such as an open camera.
  cleanup?.();
  cleanup = null;
  const route = parseHash();
  renderedDay = dates.todayKey();
  const view = ROUTES[route.name] ?? today;
  updateTabs(view.tab);
  const page = ui.el('div', { class: 'page' });
  try {
    const result = await view.render(page, route);
    if (typeof result === 'function') {
      if (token === renderToken) cleanup = result;
      else result();
    }
  } catch (err) {
    console.error(err);
    page.replaceChildren(
      ui.pageHeader('Something went wrong'),
      ui.notice(
        `This screen could not load: ${err?.message ?? err}. ` +
          'Your saved data has not been changed.',
        'error',
      ),
      ui.el('a', { class: 'button secondary', href: '#/today' }, 'Go to Today'),
    );
  }
  // A newer navigation started while this view loaded; drop this one.
  if (token !== renderToken) return;
  document.getElementById('view').replaceChildren(page);
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', renderRoute);
document.addEventListener('visibilitychange', refreshIfNewDay);
renderRoute();
db.markFirstUse().catch((err) => console.error(err));
registerServiceWorker();

/**
 * Re-render when the app resumes on a new day, so "Today" isn't yesterday.
 *
 * Home Screen apps can stay suspended overnight. Only screens that default
 * to today are refreshed, and never mid-edit, so nothing typed is lost.
 */
function refreshIfNewDay() {
  if (document.hidden || dates.todayKey() === renderedDay) return;
  const { name, params } = parseHash();
  const followsToday = name === 'today' || name === 'trends';
  if (followsToday && !params.has('date')) renderRoute();
}

/**
 * Register the service worker and offer a reload when an update is ready.
 */
async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // On first install, clients.claim() also fires controllerchange; only a
  // page that already had a worker should reload to pick up an update.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reg;
  try {
    reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
  } catch (err) {
    console.error('Service worker registration failed', err);
    return;
  }
  const offerUpdate = (worker) => {
    ui.toast('A new version is ready.', {
      actionLabel: 'Reload',
      duration: 60_000,
      onAction: () => worker.postMessage('SKIP_WAITING'),
    });
  };
  // Only an update needs a prompt; the first install has nothing to replace.
  if (reg.waiting && navigator.serviceWorker.controller) {
    offerUpdate(reg.waiting);
  }
  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) {
        offerUpdate(worker);
      }
    });
  });
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !hadController) return;
    reloading = true;
    location.reload();
  });
}
