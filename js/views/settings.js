/** Settings tab: goals, units, API keys and backup. */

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
  const settings = await prefs.getSettings();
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
  );
}
