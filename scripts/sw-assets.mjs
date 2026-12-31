/**
 * Shared helpers for the service worker asset list and cache version.
 *
 * Used by scripts/stamp-sw.mjs (writes sw.js) and tests/sw.test.js
 * (checks sw.js is up to date).
 */

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SHIPPED_DIRS = ['css', 'js', 'vendor', 'icons'];
const TOP_FILES = ['index.html', 'manifest.webmanifest'];

function walk(root, dir) {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const rel = join(dir, name);
    return statSync(join(root, rel)).isDirectory() ? walk(root, rel) : [rel];
  });
}

/**
 * List every file the app ships, as `./` paths, sorted.
 *
 * @param root - Repository root.
 * @returns Asset paths, excluding docs, licences and icon sources.
 */
export function listAssets(root) {
  const files = SHIPPED_DIRS.flatMap((d) => walk(root, d))
    .filter((f) => !/\.(md|svg)$/.test(f) && !f.endsWith('LICENSE'))
    .sort();
  return [...TOP_FILES, ...files].map((f) => `./${f}`);
}

/**
 * Hash the contents of every asset into a short cache version.
 *
 * @param root - Repository root.
 * @param assets - From listAssets.
 * @returns The first 12 hex characters of a SHA-256 over paths and bytes.
 */
export function contentVersion(root, assets) {
  const hash = createHash('sha256');
  for (const asset of assets) {
    hash.update(asset);
    hash.update(readFileSync(join(root, asset)));
  }
  return hash.digest('hex').slice(0, 12);
}

/**
 * Read the ASSETS list and VERSION from sw.js source.
 *
 * @param source - The sw.js text.
 * @returns `{ assets, version }`; assets excludes './'.
 */
export function readSw(source) {
  const block = /const ASSETS = \[([\s\S]*?)\];/.exec(source)[1];
  const assets = [...block.matchAll(/'([^']+)'/g)]
    .map((m) => m[1])
    .filter((a) => a !== './');
  const version = /const VERSION = '([^']+)';/.exec(source)[1];
  return { assets, version };
}
