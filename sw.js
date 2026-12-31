/**
 * Service worker: caches the app so it opens offline.
 *
 * VERSION is a hash of the app's files and ASSETS lists them; both are
 * written by `npm run stamp`. A new VERSION makes phones update.
 * tests/sw.test.js fails if either is out of date.
 */

const VERSION = '8d23841ad901';
const CACHE = `macros-${VERSION}`;

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './js/api/errors.js',
  './js/api/gemini.js',
  './js/api/off.js',
  './js/api/usda.js',
  './js/app.js',
  './js/db.js',
  './js/draft.js',
  './js/lib/backup.js',
  './js/lib/barcode.js',
  './js/lib/bmr.js',
  './js/lib/dates.js',
  './js/lib/image.js',
  './js/lib/nutrition.js',
  './js/lib/stats.js',
  './js/lib/units.js',
  './js/prefs.js',
  './js/scanner.js',
  './js/ui/charts.js',
  './js/ui/components.js',
  './js/ui/photo.js',
  './js/views/add.js',
  './js/views/ai.js',
  './js/views/goals.js',
  './js/views/meal.js',
  './js/views/review.js',
  './js/views/scan.js',
  './js/views/search.js',
  './js/views/settings.js',
  './js/views/today.js',
  './js/views/trends.js',
  './vendor/zxing/es/reader/index.js',
  './vendor/zxing/es/share.js',
  './vendor/zxing/reader/zxing_reader.wasm',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // 'reload' skips the HTTP cache so a new version never stores old files.
      .then((cache) =>
        cache.addAll(
          ASSETS.map((url) => new Request(url, { cache: 'reload' })),
        ),
      ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith('macros-') && name !== CACHE)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // API calls (Gemini, USDA, Open Food Facts) always go to the network.
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      caches
        .match('./index.html', { cacheName: CACHE })
        .then((cached) => cached ?? fetch(request)),
    );
    return;
  }
  event.respondWith(
    caches
      .match(request, { cacheName: CACHE, ignoreSearch: true })
      .then((cached) => cached ?? fetch(request)),
  );
});
