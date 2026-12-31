import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const ROOT = new URL('..', import.meta.url).pathname;

function walk(dir) {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const rel = join(dir, name);
    return statSync(join(ROOT, rel)).isDirectory() ? walk(rel) : [rel];
  });
}

function assetsFromSw() {
  const src = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  const block = /const ASSETS = \[([\s\S]*?)\];/.exec(src)[1];
  return [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

test('service worker precaches every shipped file', () => {
  const shipped = ['css', 'js', 'vendor', 'icons']
    .flatMap(walk)
    .filter((f) => !/\.(md|svg)$/.test(f) && !f.endsWith('LICENSE'))
    .map((f) => `./${f}`);
  const listed = new Set(assetsFromSw());
  const missing = shipped.filter((f) => !listed.has(f));
  assert.deepEqual(missing, [], 'add to ASSETS in sw.js and bump VERSION');
});

test('service worker lists no files that do not exist', () => {
  for (const asset of assetsFromSw()) {
    if (asset === './') continue;
    assert.ok(statSync(join(ROOT, asset)).isFile(), asset);
  }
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
