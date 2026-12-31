/** Barcode screen: live scanner, photo fallback and manual entry. */

import * as errors from '../api/errors.js';
import * as off from '../api/off.js';
import * as draft from '../draft.js';
import * as dates from '../lib/dates.js';
import * as scanner from '../scanner.js';
import * as ui from '../ui/components.js';

const { el } = ui;

/** The tab this view belongs to. */
export const tab = 'today';

/**
 * Render the barcode screen.
 *
 * @param root - Container element.
 * @param route - `{ params }` with `date` and `meal`.
 * @returns A cleanup function that releases the camera.
 */
export async function render(root, { params }) {
  const date = dates.isValidKey(params.get('date'))
    ? params.get('date')
    : dates.todayKey();
  const meal = draft.isMeal(params.get('meal'))
    ? params.get('meal')
    : draft.mealForTime();
  const back = `#/add?date=${date}&meal=${meal}`;

  let stopCamera = null;
  let closed = false;
  let busy = false;

  const video = el('video', {
    class: 'scan-video',
    playsinline: true,
    muted: true,
    'aria-label': 'Camera preview',
  });
  const viewfinder = el(
    'div',
    { class: 'scan-frame' },
    video,
    el('div', { class: 'scan-guide', 'aria-hidden': 'true' }),
  );
  const status = el(
    'p',
    { class: 'subtle center', 'aria-live': 'polite' },
    'Starting camera…',
  );
  const resultBox = el('div', { 'aria-live': 'polite' });

  const startCamera = async () => {
    resultBox.replaceChildren();
    status.textContent = 'Starting camera…';
    viewfinder.hidden = false;
    try {
      stopCamera = await scanner.startScanner(video, (code) => {
        stopCamera = null;
        lookup(code);
      });
      if (closed) stopCamera?.();
      else status.textContent = 'Point the camera at a barcode.';
    } catch (err) {
      viewfinder.hidden = true;
      status.textContent = '';
      resultBox.replaceChildren(
        ui.notice(err.message, 'warn', retryButton()),
      );
    }
  };

  const retryButton = () =>
    el(
      'button',
      { type: 'button', class: 'button secondary', onclick: startCamera },
      'Scan again',
    );

  const manualButton = (fields = {}) =>
    el(
      'button',
      {
        type: 'button',
        class: 'button secondary',
        onclick: () => {
          draft.setDraft({
            date,
            meal,
            items: [draft.makeItem({ source: 'manual', ...fields })],
          });
          location.hash = '#/review?edit=0';
        },
      },
      'Enter manually',
    );

  const lookup = async (raw) => {
    const code = off.cleanBarcode(raw);
    if (!code) {
      resultBox.replaceChildren(
        ui.notice('Enter 8 to 14 digits from the barcode.', 'error'),
      );
      return;
    }
    if (busy) return;
    busy = true;
    stopCamera?.();
    stopCamera = null;
    viewfinder.hidden = true;
    status.textContent = `Looking up ${code}…`;
    resultBox.replaceChildren();
    try {
      const product = await off.lookupBarcode(code);
      if (closed) return;
      status.textContent = '';
      if (!product) {
        resultBox.replaceChildren(
          ui.notice(
            `Barcode ${code} isn't in Open Food Facts.`,
            'warn',
            el(
              'p',
              null,
              'You can enter it manually, or try a food search instead.',
            ),
            manualButton({ barcode: code }),
            el(
              'a',
              {
                class: 'button secondary',
                href: `#/search?date=${date}&meal=${meal}`,
              },
              'Search foods',
            ),
            retryButton(),
          ),
        );
        return;
      }
      if (!product.hasNutrition) {
        resultBox.replaceChildren(
          ui.notice(
            `Found “${product.name}”, but it has no nutrition data.`,
            'warn',
            el('p', null, 'Enter the values from the label instead.'),
            manualButton({
              name: product.name,
              brand: product.brand,
              barcode: code,
              food: product.food,
            }),
            retryButton(),
          ),
        );
        return;
      }
      draft.setDraft({
        date,
        meal,
        items: [
          draft.makeItem({
            name: product.name,
            brand: product.brand,
            food: product.food,
            barcode: code,
            source: 'off',
          }),
        ],
      });
      location.hash = '#/review';
    } catch (err) {
      status.textContent = '';
      const message =
        err instanceof errors.ApiError
          ? err.message
          : 'Something went wrong looking up that barcode.';
      resultBox.replaceChildren(
        ui.notice(
          message,
          'error',
          manualButton({ barcode: code }),
          retryButton(),
        ),
      );
    } finally {
      busy = false;
    }
  };

  const codeInput = el('input', {
    type: 'text',
    inputmode: 'numeric',
    autocomplete: 'off',
    pattern: '[0-9]*',
    class: 'input',
    placeholder: 'e.g. 012345678905',
    'aria-label': 'Barcode number',
  });
  const photoInput = el('input', {
    type: 'file',
    accept: 'image/*',
    capture: 'environment',
    hidden: true,
    onchange: async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      stopCamera?.();
      stopCamera = null;
      viewfinder.hidden = true;
      status.textContent = 'Reading barcode from photo…';
      try {
        const code = await scanner.readFromImage(file);
        if (code) {
          lookup(code);
        } else {
          status.textContent = '';
          resultBox.replaceChildren(
            ui.notice(
              'No barcode found in that photo. Try again closer, with ' +
                'good light, or type the number.',
              'warn',
              retryButton(),
            ),
          );
        }
      } catch {
        status.textContent = '';
        resultBox.replaceChildren(
          ui.notice('The barcode reader could not load.', 'error'),
        );
      }
    },
  });

  ui.mount(
    root,
    ui.pageHeader('Scan a barcode', {
      action: ui.headerAction('Cancel', back),
    }),
    viewfinder,
    status,
    resultBox,
    el(
      'form',
      {
        class: 'card',
        onsubmit: (e) => {
          e.preventDefault();
          codeInput.blur();
          lookup(codeInput.value);
        },
      },
      el('h2', null, 'Type the barcode'),
      el(
        'div',
        { class: 'inline-form' },
        codeInput,
        el('button', { type: 'submit', class: 'button primary' }, 'Look up'),
      ),
    ),
    el(
      'button',
      {
        type: 'button',
        class: 'button secondary',
        onclick: () => photoInput.click(),
      },
      'Scan from a photo instead',
    ),
    photoInput,
  );

  const onHide = () => {
    if (document.hidden && stopCamera) {
      stopCamera();
      stopCamera = null;
      viewfinder.hidden = true;
      status.textContent = '';
      resultBox.replaceChildren(
        ui.notice('Camera paused.', 'info', retryButton()),
      );
    }
  };
  document.addEventListener('visibilitychange', onHide);
  // Start after the router attaches the page to the document.
  setTimeout(() => {
    if (!closed) startCamera();
  }, 0);

  return () => {
    closed = true;
    stopCamera?.();
    document.removeEventListener('visibilitychange', onHide);
  };
}
