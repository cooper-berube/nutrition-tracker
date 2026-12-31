/** A hidden file input for taking or choosing a meal photo. */

import * as image from '../lib/image.js';
import * as ui from './components.js';

/**
 * Create a photo picker. Call `open()` from a tap handler; iOS only shows
 * the camera and library sheet in direct response to a tap.
 *
 * @param onPhoto - Called with the resized photo.
 * @param onError - Called with a user-facing message if decoding fails.
 * @param onBusy - Called with true while the photo is being resized.
 * @returns `{ input, open }`; add `input` to the page.
 */
export function photoPicker(onPhoto, onError, onBusy = () => {}) {
  const input = ui.el('input', {
    type: 'file',
    accept: 'image/*',
    hidden: true,
    onchange: async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      onBusy(true);
      try {
        onPhoto(await image.resizeToJpeg(file));
      } catch (err) {
        onError(err?.message ?? "This photo couldn't be opened.");
      } finally {
        onBusy(false);
      }
    },
  });
  return { input, open: () => input.click() };
}
