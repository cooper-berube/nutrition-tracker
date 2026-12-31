/** Add food screen: meal choice, photo, barcode, search or describe. */

import * as draft from '../draft.js';
import * as dates from '../lib/dates.js';
import * as ui from '../ui/components.js';
import * as photo from '../ui/photo.js';

const { el } = ui;

/** The tab this view belongs to. */
export const tab = 'today';

/**
 * Render the add screen.
 *
 * @param root - Container element.
 * @param route - `{ params }` with `date` and `meal`.
 */
export async function render(root, { params }) {
  const date = dates.isValidKey(params.get('date'))
    ? params.get('date')
    : dates.todayKey();
  const state = {
    meal: draft.isMeal(params.get('meal'))
      ? params.get('meal')
      : draft.mealForTime(),
  };
  const query = () => `date=${date}&meal=${state.meal}`;
  const status = el('div', { 'aria-live': 'polite' });
  const cardText = el(
    'span',
    { class: 'photo-card-detail' },
    'Get an estimate of your meal',
  );

  const picker = photo.photoPicker(
    (p) => {
      draft.setPendingPhoto(p);
      location.hash = `#/ai?mode=photo&${query()}`;
    },
    (message) => status.replaceChildren(ui.notice(message, 'error')),
    (busy) => {
      photoCard.disabled = busy;
      cardText.textContent = busy
        ? 'Preparing photo…'
        : 'Get an estimate of your meal';
    },
  );

  const photoCard = el(
    'button',
    { type: 'button', class: 'photo-card', onclick: picker.open },
    ui.icon('camera'),
    el('span', { class: 'photo-card-title' }, 'Take a photo'),
    cardText,
  );

  const searchInput = el('input', {
    type: 'search',
    class: 'input',
    enterkeyhint: 'search',
    autocomplete: 'off',
    placeholder: 'Two eggs and toast',
    'aria-label': 'Search or describe it',
  });

  ui.mount(
    root,
    ui.pageHeader('Add food', {
      action: ui.headerAction('Cancel', `#/today?date=${date}`),
    }),
    date === dates.todayKey()
      ? null
      : el('p', { class: 'subtle' }, `For ${dates.labelForKey(date)}`),
    ui.segmented('meal', draft.MEALS, state.meal, (meal) => {
      state.meal = meal;
    }),
    photoCard,
    picker.input,
    status,
    el(
      'button',
      {
        type: 'button',
        class: 'button secondary big',
        onclick: () => {
          location.hash = `#/scan?${query()}`;
        },
      },
      ui.icon('barcode'),
      'Scan a barcode',
    ),
    el(
      'form',
      {
        class: 'field',
        role: 'search',
        onsubmit: (e) => {
          e.preventDefault();
          const q = searchInput.value.trim();
          if (!q) return;
          searchInput.blur();
          location.hash = `#/search?${query()}&q=${encodeURIComponent(q)}`;
        },
      },
      el('label', { for: 'add-search' }, 'Search or describe it'),
      Object.assign(searchInput, { id: 'add-search' }),
    ),
    el(
      'button',
      {
        type: 'button',
        class: 'link center-link',
        onclick: () => {
          draft.setDraft({
            date,
            meal: state.meal,
            items: [draft.makeItem({ source: 'manual' })],
          });
          location.hash = '#/review?edit=0';
        },
      },
      'Enter numbers myself',
    ),
  );
}
