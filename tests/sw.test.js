import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import * as swAssets from '../scripts/sw-assets.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const sw = swAssets.readSw(readFileSync(join(ROOT, 'sw.js'), 'utf8'));

test('service worker precaches exactly the shipped files', () => {
  assert.deepEqual(sw.assets, swAssets.listAssets(ROOT), 'run npm run stamp');
});

test('service worker VERSION matches the files (run npm run stamp)', () => {
  // Without a new VERSION, installed phones would keep the old copy.
  const expected = swAssets.contentVersion(ROOT, swAssets.listAssets(ROOT));
  assert.equal(sw.version, expected, 'run npm run stamp');
});

test('manifest icons exist and paths are relative', () => {
  const manifest = JSON.parse(
    readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'),
  );
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  for (const icon of manifest.icons) {
    assert.ok(!icon.src.startsWith('/'), icon.src);
    assert.ok(statSync(join(ROOT, icon.src)).isFile(), icon.src);
  }
});
