/** Trends tab: charts for weight, calories and macros. */

import * as ui from '../ui/components.js';

/** The tab this view belongs to. */
export const tab = 'trends';

/**
 * Render the trends screen.
 *
 * @param root - Container element.
 */
export async function render(root) {
  ui.mount(
    root,
    ui.pageHeader('Trends'),
    ui.notice('Charts arrive in a later stage.', 'info'),
  );
}
