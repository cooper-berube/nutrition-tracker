/** AI screen: estimate a meal from a photo or a description, right away. */

import * as db from '../db.js';
import * as errors from '../api/errors.js';
import * as gemini from '../api/gemini.js';
import * as draft from '../draft.js';
import * as dates from '../lib/dates.js';
import * as prefs from '../prefs.js';
import * as ui from '../ui/components.js';
import * as photo from '../ui/photo.js';

const { el } = ui;

/** The tab this view belongs to. */
export const tab = 'today';

/**
 * Render the AI screen and start estimating.
 *
 * @param root - Container element.
 * @param route - `{ params }`: `mode` ('photo' or 'text'), `q` for text,
 *     `date` and `meal`.
 * @returns A cleanup function.
 */
export async function render(root, { params }) {
  const mode = params.get('mode') === 'text' ? 'text' : 'photo';
  const text = (params.get('q') ?? '').trim();
  const date = dates.isValidKey(params.get('date'))
    ? params.get('date')
    : dates.todayKey();
  const meal = draft.isMeal(params.get('meal'))
    ? params.get('meal')
    : draft.mealForTime();
  const addHash = `#/add?date=${date}&meal=${meal}`;
  let current = mode === 'photo' ? draft.getPendingPhoto() : null;
  if ((mode === 'photo' && !current) || (mode === 'text' && !text)) {
    location.replace(addHash);
    return undefined;
  }
  const [apiKey, settings] = await Promise.all([
    db.getSecret('geminiKey'),
    prefs.getSettings(),
  ]);

  let closed = false;
  let run = 0;
  let previewUrl = null;
  const preview = el('img', { class: 'meal-photo', alt: 'Your meal' });
  const status = el('div', { 'aria-live': 'polite' });

  const showPhoto = (p) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(p.blob);
    preview.src = previewUrl;
  };

  const picker = photo.photoPicker(
    (p) => {
      current = p;
      draft.setPendingPhoto(p);
      showPhoto(p);
      estimate();
    },
    (message) => status.replaceChildren(ui.notice(message, 'error')),
  );

  const manualButton = () =>
    el(
      'button',
      {
        type: 'button',
        class: 'button secondary',
        onclick: () => {
          draft.setDraft({
            date,
            meal,
            items: [draft.makeItem({ source: 'manual', name: text })],
          });
          location.hash = '#/review?edit=0';
        },
      },
      'Enter numbers myself',
    );

  const estimate = async () => {
    // A retake starts a new run; answers from older runs are dropped so a
    // result is never paired with a different photo.
    const id = ++run;
    const photoUsed = current;
    status.replaceChildren(
      el(
        'div',
        { class: 'working' },
        el('span', { class: 'spinner', 'aria-hidden': 'true' }),
        el('p', null, 'Estimating your meal…'),
      ),
    );
    try {
      const items = await gemini.estimateMeal(
        { text, imageBase64: mode === 'photo' ? photoUsed.base64 : null },
        { apiKey, model: settings.geminiModel },
      );
      if (closed || id !== run) return;
      if (items.length === 0) {
        status.replaceChildren(
          ui.notice(
            mode === 'photo'
              ? "The AI didn't find any food in this photo."
              : "The AI couldn't find any food in that description.",
            'warn',
            mode === 'photo' ? retakeButton() : null,
            manualButton(),
          ),
        );
        return;
      }
      draft.setDraft({
        date,
        meal,
        photo: mode === 'photo' ? photoUsed : null,
        items: items.map((item) =>
          draft.makeItem({
            ...gemini.toDraftFields(item),
            source: mode === 'photo' ? 'ai-photo' : 'ai-text',
            estimate: true,
          }),
        ),
      });
      draft.setPendingPhoto(null);
      location.replace('#/review');
    } catch (err) {
      if (closed || id !== run) return;
      const known = err instanceof errors.ApiError;
      const fixInSettings =
        known &&
        ['missing-key', 'invalid-key', 'model-not-found'].includes(err.kind);
      status.replaceChildren(
        ui.notice(
          known ? err.message : 'Something went wrong. Try again.',
          'error',
          fixInSettings
            ? el(
                'a',
                { class: 'button secondary', href: '#/settings' },
                'Open Settings',
              )
            : el(
                'button',
                {
                  type: 'button',
                  class: 'button secondary',
                  onclick: estimate,
                },
                'Try again',
              ),
          manualButton(),
        ),
      );
    }
  };

  const retakeButton = () =>
    el(
      'button',
      { type: 'button', class: 'button secondary', onclick: picker.open },
      'Retake photo',
    );

  ui.mount(
    root,
    ui.pageHeader(mode === 'photo' ? 'Your meal' : 'Describe a meal', {
      action:
        mode === 'photo'
          ? ui.headerAction('Retake', picker.open)
          : ui.headerAction('Cancel', addHash),
    }),
    mode === 'photo' ? preview : el('p', { class: 'quote' }, `“${text}”`),
    picker.input,
    status,
    el(
      'p',
      { class: 'hint center' },
      'Results are AI estimates. You can check and edit them next.',
    ),
  );
  if (mode === 'photo') showPhoto(current);
  estimate();

  return () => {
    closed = true;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  };
}
