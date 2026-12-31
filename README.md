# Macros: personal calorie and macro tracker

An installable web app (PWA) for tracking calories, protein, carbs, fat,
water and body weight. It's built for iPhone and hosted free on GitHub
Pages. There's no account, no backend and no build step: your diary lives
in your phone's browser storage (IndexedDB) and nowhere else.

- **Log food** from a meal photo or a short description (AI estimate via
  Google Gemini), a barcode scan (Open Food Facts), a food search (USDA
  FoodData Central) or manual entry. Every method opens an editable review
  screen, and nothing is saved until you confirm.
- **Today**: calories remaining, protein/carbs/fat bars, water, and calories
  by meal. Tap a meal to see, edit or delete its foods. Tap the date to pick
  a day, or swipe left and right.
- **Add food**: take a photo, scan a barcode, or type in the search box.
  Typing shows food-database matches plus an option to have the AI estimate
  a whole meal from your description.
- **Trends**: weight, calories and macros over 7, 30 or 90 days.
- **Goals**: enter your own, or start from a Mifflin-St Jeor estimate.
- **Backup**: export and import a JSON file. API keys are never included.

## 1. Get your API keys

Both keys are free. You paste them into **Settings → API keys** on your
phone. They're stored only on that device, sent only to the service they
belong to, and never committed, logged or included in backups.

### Google Gemini (photo and description logging)

1. Go to <https://aistudio.google.com/apikey> and sign in with a Google
   account.
2. Click **Create API key**. Let it create a new project if asked.
3. Copy the key (it starts with `AIza…`).

The default model is **`gemini-3.5-flash-lite`**. In December 2026 Google's
docs listed it as stable, on the free tier, and accepting images.
(`gemini-2.5-flash` is deprecated.) You can change the model name in
Settings if Google renames or retires it. Free-tier limits are set per
project and shown in AI Studio. Daily limits reset at midnight Pacific
time. Google's terms allow free-tier requests to be used to improve its
products, so avoid photographing anything private.

**Optional hardening:** in the Google Cloud console
(APIs & Services → Credentials → your key), restrict the key to the
*Generative Language API*. Under *Application restrictions* choose
*Websites* and add `https://<your-username>.github.io/*`. Then a leaked key
won't work from anywhere else.

### USDA FoodData Central (food search)

1. Go to <https://fdc.nal.usda.gov/api-key-signup> and fill in the form.
2. The key arrives by email within a minute or two.

The USDA API only accepts the key as a URL parameter from browsers, so it
travels in the request URL over HTTPS. The app never logs or displays that
URL.

Barcode lookups use Open Food Facts, which needs no key.

## 2. Publish on GitHub Pages

The repo is plain static files with relative paths, so it works at
`https://<username>.github.io/<repo-name>/` without changes.

1. Push this repository to GitHub (for example
   `github.com/<username>/nutrition-tracker`). It can be public or private,
   but Pages on a private repo needs a paid plan.
2. On GitHub, open the repo → **Settings** → **Pages**.
3. Under **Build and deployment**, set **Source** to *Deploy from a branch*,
   **Branch** to `main` and the folder to `/ (root)`. Click **Save**.
4. Wait a minute, then reload the Pages settings. It shows your site's
   address, e.g. `https://<username>.github.io/nutrition-tracker/`.

The site has no secrets in it. Keys only exist on your phone.

## 3. Add it to your iPhone Home Screen

1. Open the site's address in **Safari** (it must be Safari).
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Open **Macros** from the Home Screen icon from now on. It runs full
   screen and works offline.
4. Go to **Settings**: paste your keys and tap **Save** under each one, set
   your units, and set goals.

**Why the Home Screen matters:** Safari may delete storage for websites
you haven't visited in about a week. Home Screen apps are exempt, but
export a backup now and then anyway (Settings → Export backup → Save to
Files). The app reminds you if 14 days pass without one.

The camera asks for permission the first time you scan a barcode. If you
deny it, allow it again in the iPhone **Settings** app (Safari → Camera,
or the app's entry), or type the barcode number instead.

## Updating the app

After changing any file, run `npm run stamp` and commit `sw.js` along
with your change. It writes the precache list and a `VERSION` hashed from
the file contents. Phones download the new version in the background and
show **"A new version is ready. Reload"**. `npm test` fails if you forget,
because otherwise phones would keep the old cached copy.

## Development

No install step is needed. Node is only used to run the tests.

```sh
python3 -m http.server 8000   # then open http://localhost:8000
npm test                      # unit tests (Node's built-in runner)
npm run stamp                 # refresh sw.js after changing files
```

The service worker caches files aggressively. While developing, use a
private window or tick *Update on reload* in DevTools → Application →
Service Workers.

### Project layout

```
index.html               App shell, tab bar
manifest.webmanifest     PWA manifest
sw.js                    Service worker (offline cache)
css/app.css              All styles
icons/                   App icons (icon.svg is the source)
js/app.js                Router and service worker registration
js/db.js                 IndexedDB; API keys live in a separate store
js/prefs.js              Settings and goals
js/draft.js              Pending items shown on the review screen
js/scanner.js            Camera barcode scanning
js/lib/                  Pure logic: nutrition math, dates, units, BMR,
                         backup format, stats, image resizing
js/api/                  Gemini, USDA, Open Food Facts, error mapping
js/ui/                   DOM helpers and SVG charts
js/views/                One module per screen
vendor/zxing/            zxing-wasm 3.1.9 barcode reader (MIT), vendored
tests/                   Unit tests
scripts/                 sw.js stamping (dev only, not shipped)
```

### How the numbers work

- Foods are stored per 100 g, or per serving when no weight is known.
  Changing the amount rescales everything.
- Energy given in kJ is converted at 4.184 kJ per kcal.
- Missing values show as "–" and stay unknown. They are never counted as
  zero, and totals note when something is unknown.
- Dates are local calendar days (`YYYY-MM-DD`), so late-night entries
  stay on the right day, including across daylight-saving changes.
- Liquids listed per 100 ml are treated as roughly 100 g.
- AI results and the calorie calculator are estimates and are labelled as
  such.

### Gemini integration note

Google's 3.x models are only available through the Interactions API
(`POST /v1beta/interactions`). Google's examples send an `Api-Revision`
header, but browsers can't send it (it fails the CORS check), so the app
leaves it out. The app asks for JSON with a schema, also describes the
format in the prompt, validates every answer, and retries once without
the schema option if Google rejects it. If AI logging ever fails with "the
AI's answer couldn't be read", check Google's docs for API changes.

## Not included (by design)

Accounts, cloud sync, Apple Health, exercise, saved meals, and vitamins
and minerals.
