/** Settings tab: goals, units, API keys and backup. */

import * as db from '../db.js';
import * as prefs from '../prefs.js';
import * as ui from '../ui/components.js';

const { el } = ui;

/** The tab this view belongs to. */
export const tab = 'settings';

/**
 * Render the settings screen.
 *
 * @param root - Container element.
 */
export async function render(root) {
  const [settings, geminiKey, usdaKey] = await Promise.all([
    prefs.getSettings(),
    db.getSecret('geminiKey'),
    db.getSecret('usdaKey'),
  ]);
  const setUnit = (key) => async (value) => {
    await prefs.updateSettings({ [key]: value });
    ui.toast('Saved');
  };

  ui.mount(
    root,
    ui.pageHeader('Settings'),
    el(
      'section',
      { class: 'card list' },
      el(
        'a',
        { class: 'list-row', href: '#/goals' },
        el('span', null, 'Goals and calorie estimate'),
        ui.icon('next'),
      ),
    ),
    el(
      'section',
      { class: 'card' },
      el('h2', null, 'Units'),
      el(
        'div',
        { class: 'field' },
        el('span', { class: 'label' }, 'Body weight'),
        ui.segmented(
          'weightUnit',
          [
            ['lb', 'lb'],
            ['kg', 'kg'],
          ],
          settings.weightUnit,
          setUnit('weightUnit'),
        ),
      ),
      el(
        'div',
        { class: 'field' },
        el('span', { class: 'label' }, 'Water'),
        ui.segmented(
          'waterUnit',
          [
            ['oz', 'fl oz'],
            ['ml', 'ml'],
          ],
          settings.waterUnit,
          setUnit('waterUnit'),
        ),
      ),
    ),
    keysCard(settings, geminiKey, usdaKey),
  );
}

/**
 * Build the API keys card. Keys are stored only on this device.
 *
 * @param settings - Current settings, for the Gemini model name.
 * @param geminiKey - The saved Gemini key, or ''.
 * @param usdaKey - The saved USDA key, or ''.
 * @returns The card.
 */
function keysCard(settings, geminiKey, usdaKey) {
  const modelInput = el('input', {
    type: 'text',
    class: 'input',
    autocomplete: 'off',
    autocapitalize: 'off',
    autocorrect: 'off',
    spellcheck: 'false',
    value: settings.geminiModel,
  });
  return el(
    'section',
    { class: 'card' },
    el('h2', null, 'API keys'),
    el(
      'p',
      { class: 'subtle' },
      'Keys are saved only on this device. They are never included in ' +
        'backups. See the README for how to get them.',
    ),
    keyField('Google Gemini API key', 'geminiKey', geminiKey),
    keyField('USDA FoodData Central API key', 'usdaKey', usdaKey),
    ui.field(
      'Gemini model',
      modelInput,
      `Used for photo and description logging. Default: ` +
        `${prefs.DEFAULT_SETTINGS.geminiModel}.`,
    ),
    el(
      'button',
      {
        type: 'button',
        class: 'button secondary',
        onclick: async () => {
          const model = modelInput.value.trim();
          if (!/^[\w.-]+$/.test(model)) {
            ui.toast('Enter a model name like gemini-3.5-flash-lite', {
              error: true,
            });
            return;
          }
          await prefs.updateSettings({ geminiModel: model });
          ui.toast('Model saved');
        },
      },
      'Save model',
    ),
  );
}

/**
 * Build a masked key input with Save and Show controls.
 *
 * @param label - Field label.
 * @param name - Secret name in storage.
 * @param saved - The saved value.
 * @returns The field.
 */
function keyField(label, name, saved) {
  const input = el('input', {
    type: 'text',
    class: 'input masked',
    autocomplete: 'off',
    autocapitalize: 'off',
    autocorrect: 'off',
    spellcheck: 'false',
    placeholder: 'Paste key',
    value: saved,
  });
  const status = el(
    'p',
    { class: 'hint' },
    saved ? 'Saved on device.' : 'Not set.',
  );
  return el(
    'div',
    { class: 'field' },
    el('label', { for: `key-${name}` }, label),
    el(
      'div',
      { class: 'key-row' },
      Object.assign(input, { id: `key-${name}` }),
      el(
        'button',
        {
          type: 'button',
          class: 'button secondary',
          'aria-label': `Show or hide ${label}`,
          onclick: (e) => {
            const masked = input.classList.toggle('masked');
            e.currentTarget.textContent = masked ? 'Show' : 'Hide';
          },
        },
        'Show',
      ),
    ),
    el(
      'div',
      { class: 'row-2' },
      el(
        'button',
        {
          type: 'button',
          class: 'button primary',
          onclick: async () => {
            await db.setSecret(name, input.value);
            const has = Boolean(input.value.trim());
            status.textContent = has ? 'Saved on device.' : 'Not set.';
            ui.toast(has ? 'Key saved' : 'Key removed');
          },
        },
        'Save',
      ),
      el(
        'button',
        {
          type: 'button',
          class: 'button secondary',
          onclick: async () => {
            input.value = '';
            await db.setSecret(name, '');
            status.textContent = 'Not set.';
            ui.toast('Key removed');
          },
        },
        'Remove',
      ),
    ),
    status,
  );
}
