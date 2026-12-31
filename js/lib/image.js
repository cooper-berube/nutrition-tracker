/** Shrink photos before sending them to the AI. */

/** Longest side of the resized image, in pixels. */
export const MAX_SIDE = 1024;

/**
 * Scale dimensions to fit within a square, keeping the aspect ratio.
 *
 * Images already small enough are not enlarged.
 *
 * @param width - Original width.
 * @param height - Original height.
 * @param max - Longest allowed side.
 * @returns `{ width, height }`, whole pixels, at least 1.
 */
export function fitWithin(width, height, max = MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("This image couldn't be opened."));
    };
    img.src = url;
  });
}

/**
 * Resize an image file to a JPEG no larger than MAX_SIDE on its long side.
 *
 * Browsers apply the photo's EXIF orientation when decoding, so the result
 * is upright. Re-encoding also drops EXIF metadata such as location.
 *
 * @param file - An image file from a file input.
 * @param quality - JPEG quality from 0 to 1.
 * @returns `{ blob, base64, width, height }`.
 * @throws Error if the image can't be decoded.
 */
export async function resizeToJpeg(file, quality = 0.8) {
  const img = await loadImage(file);
  const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image encoding failed.'))),
      'image/jpeg',
      quality,
    );
  });
  const base64 = await blobToBase64(blob);
  return { blob, base64, width, height };
}

/**
 * Read a blob as base64 without the data-URL prefix.
 *
 * @param blob - Any blob.
 * @returns Base64 text.
 */
export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
