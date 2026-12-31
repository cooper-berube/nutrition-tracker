/**
 * Barcode scanning with the camera, using the vendored zxing-wasm reader.
 *
 * The reader is loaded on first use so it doesn't slow down app start.
 */

import * as barcode from './lib/barcode.js';

const FORMATS = ['EAN13', 'EAN8', 'UPCA', 'UPCE'];
const SCAN_INTERVAL_MS = 120;
const CROP_WIDTH = 720;

let readerPromise = null;

/** Error thrown when the camera can't be used. */
export class CameraError extends Error {
  /**
   * Create a camera error.
   *
   * @param message - A user-facing message.
   */
  constructor(message) {
    super(message);
    this.name = 'CameraError';
  }
}

/**
 * Load the zxing reader, pointing it at the vendored WASM file.
 *
 * @returns The reader module.
 */
export function loadReader() {
  if (!readerPromise) {
    readerPromise = import('../vendor/zxing/es/reader/index.js').then(
      async (mod) => {
        const wasmBase = new URL('../vendor/zxing/reader/', import.meta.url);
        await mod.prepareZXingModule({
          overrides: {
            locateFile: (path) => new URL(path, wasmBase).href,
          },
          fireImmediately: true,
        });
        return mod;
      },
    );
    readerPromise.catch(() => {
      readerPromise = null;
    });
  }
  return readerPromise;
}

async function readFrom(input) {
  const reader = await loadReader();
  const results = await reader.readBarcodes(input, {
    formats: FORMATS,
    tryHarder: true,
    maxNumberOfSymbols: 1,
  });
  const hit = results.find((r) => r.isValid && r.text);
  if (!hit) return null;
  if (hit.format === 'UPCE') return barcode.upcEToUpcA(hit.text) ?? hit.text;
  return hit.text;
}

/**
 * Read a barcode from a still photo.
 *
 * @param file - An image file.
 * @returns The barcode digits, or null if none was found.
 */
export function readFromImage(file) {
  return readFrom(file);
}

function cameraMessage(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return (
        'Camera access was blocked. Allow camera access for this app in ' +
        'iPhone Settings, or type the barcode below.'
      );
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera was found. Type the barcode below instead.';
    case 'NotReadableError':
      return 'The camera is in use by another app. Close it and try again.';
    default:
      return 'The camera could not start. Type the barcode below instead.';
  }
}

/**
 * Start scanning from the rear camera into a video element.
 *
 * Calls `onDetect` once with the first code that reads the same in two
 * consecutive frames, then stops the camera.
 *
 * @param video - A `<video>` element to show the preview in.
 * @param onDetect - Called with the barcode digits.
 * @returns A function that stops scanning and releases the camera.
 * @throws CameraError if the camera is unavailable or blocked.
 */
export async function startScanner(video, onDetect) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError(
      'This browser cannot use the camera here. Type the barcode below.',
    );
  }
  const readerReady = loadReader();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    });
  } catch (err) {
    throw new CameraError(cameraMessage(err));
  }

  let stopped = false;
  let timer = null;
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    for (const track of stream.getTracks()) track.stop();
    video.srcObject = null;
  };

  video.setAttribute('playsinline', '');
  video.muted = true;
  video.srcObject = stream;
  try {
    await video.play();
    await readerReady;
  } catch (err) {
    stop();
    if (err instanceof CameraError) throw err;
    throw new CameraError(
      'The barcode reader could not load. Type the barcode below instead.',
    );
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let lastText = null;

  const readFrame = async () => {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;
    // Read the middle band of the frame, where the guide box is.
    const sw = vw * 0.8;
    const sh = vh * 0.5;
    const scale = Math.min(1, CROP_WIDTH / sw);
    canvas.width = Math.round(sw * scale);
    canvas.height = Math.round(sh * scale);
    ctx.drawImage(
      video,
      (vw - sw) / 2,
      (vh - sh) / 2,
      sw,
      sh,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    return readFrom(ctx.getImageData(0, 0, canvas.width, canvas.height));
  };

  const tick = async () => {
    if (stopped) return;
    try {
      const text = await readFrame();
      if (stopped) return;
      if (text && text === lastText) {
        stop();
        onDetect(text);
        return;
      }
      lastText = text;
    } catch {
      // A single bad frame is not fatal; keep scanning.
    }
    timer = setTimeout(tick, SCAN_INTERVAL_MS);
  };
  tick();
  return stop;
}
