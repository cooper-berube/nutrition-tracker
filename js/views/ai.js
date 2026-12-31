/** AI logging screen: estimate a meal from a photo or a description. */

import * as db from '../db.js';
import * as errors from '../api/errors.js';
import * as gemini from '../api/gemini.js';
import * as draft from '../draft.js';
import * as dates from '../lib/dates.js';
import * as image from '../lib/image.js';
import * as prefs from '../prefs.js';
import * as ui from '../ui/components.js';

const { el } = ui;

/** The tab this view belongs to. */
export const tab = 'today';

/**
 * Render the AI screen.
 *
 * @param root - Container element.
 * @param route - `{ params }` with `mode` ('photo' or 'text'), `date` and
 *     `meal`.
 * @returns A cleanup function.
 */
export async function render(root, { params }) {
  const mode = params.get('mode') === 'text' ? 'text' : 'photo';
  const date = dates.isValidKey(params.get('date'))
    ? params.get('date')
    : dates.todayKey();
  const meal = draft.isMeal(params.get('meal'))
    ? params.get('meal')
    : draft.mealForTime();
  const [apiKey, settings] = await Promise.all([
    db.getSecret('geminiKey'),
    prefs.getSettings(),
  ]);

  let closed = false;
  let photo = null;
  let previewUrl = null;

  const status = el('div', { 'aria-live': 'polite' });
  const preview = el('img', { class: 'photo-preview', alt: 'Meal photo' });
  preview.hidden = true;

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
            items: [draft.makeItem({ source: 'manual' })],
          });
          location.hash = '#/review';
        },
      },
      'Enter manually',
    );

  const textInput = el('textarea', {
    class: 'input',
    rows: mode === 'text' ? 4 : 2,
    placeholder:
      mode === 'text'
        ? 'e.g. two scrambled eggs, a slice of buttered toast, black coffee'
        : 'Optional: anything the photo might not show, e.g. “cooked in ' +
          'butter”, “large bowl”',
    'aria-label': mode === 'text' ? 'Describe what you ate' : 'Extra details',
  });

  const analyzeButton = el(
    'button',
    { type: 'button', class: 'button primary', onclick: () => analyze() },
    'Estimate nutrition',
  );

  const fileInput = el('input', {
    type: 'file',
    accept: 'image/*',
    hidden: true,
    onchange: async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      status.replaceChildren(
        el('p', { class: 'subtle center' }, 'Preparing photo…'),
      );
      try {
        photo = await image.resizeToJpeg(file);
      } catch (err) {
        photo = null;
        status.replaceChildren(ui.notice(err.message, 'error'));
        return;
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(photo.blob);
      preview.src = previewUrl;
      preview.hidden = false;
      pickButton.textContent = 'Choose a different photo';
      status.replaceChildren();
    },
  });
  const pickButton = el(
    'button',
    {
      type: 'button',
      class: 'button secondary',
      onclick: () => fileInput.click(),
    },
    ui.icon('camera'),
    'Take or choose a photo',
  );

  const analyze = async () => {
    const text = textInput.value.trim();
    if (mode === 'photo' && !photo) {
      status.replaceChildren(ui.notice('Add a photo first.', 'error'));
      return;
    }
    if (mode === 'text' && !text) {
      status.replaceChildren(
        ui.notice('Describe what you ate first.', 'error'),
      );
      return;
    }
    analyzeButton.disabled = true;
    status.replaceChildren(
      el(
        'p',
        { class: 'subtle center' },
        'Estimating… this can take a few seconds.',
      ),
    );
    try {
      const items = await gemini.estimateMeal(
        { text, imageBase64: mode === 'photo' ? photo.base64 : null },
        { apiKey, model: settings.geminiModel },
      );
      if (closed) return;
      if (items.length === 0) {
        status.replaceChildren(
          ui.notice(
            mode === 'photo'
              ? "The AI didn't find any food in this photo."
              : "The AI couldn't find any food in that description.",
            'warn',
            manualButton(),
          ),
        );
        return;
      }
      draft.setDraft({
        date,
        meal,
        items: items.map((item) =>
          draft.makeItem({
            ...gemini.toDraftFields(item),
            source: mode === 'photo' ? 'ai-photo' : 'ai-text',
            estimate: true,
          }),
        ),
      });
      location.hash = '#/review';
    } catch (err) {
      if (closed) return;
      const known = err instanceof errors.ApiError;
      const keyProblem =
        known && (err.kind === 'missing-key' || err.kind === 'invalid-key');
      const modelProblem = known && err.kind === 'model-not-found';
      status.replaceChildren(
        ui.notice(
          known ? err.message : 'Something went wrong. Try again.',
          'error',
          keyProblem || modelProblem
            ? el(
                'a',
                { class: 'button secondary', href: '#/settings' },
                'Open Settings',
              )
            : null,
          manualButton(),
        ),
      );
    } finally {
      analyzeButton.disabled = false;
    }
  };

  ui.mount(
    root,
    ui.pageHeader(mode === 'photo' ? 'Meal photo' : 'Describe a meal', {
      back: `#/add?date=${date}&meal=${meal}`,
    }),
    apiKey
      ? null
      : ui.notice(
          'AI logging needs a free Gemini API key.',
          'warn',
          el(
            'a',
            { class: 'button secondary', href: '#/settings' },
            'Add key in Settings',
          ),
          manualButton(),
        ),
    mode === 'photo' ? [preview, pickButton, fileInput] : null,
    ui.field(
      mode === 'text' ? 'What did you eat?' : 'Details (optional)',
      textInput,
      mode === 'text'
        ? 'Include amounts if you know them, like “1 cup” or “200 g”.'
        : null,
    ),
    analyzeButton,
    status,
    el(
      'p',
      { class: 'hint center' },
      'Results are AI estimates. You can edit everything before saving.',
    ),
  );

  return () => {
    closed = true;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  };
}
