/**
 * Update sw.js with the current asset list and a content-hash VERSION.
 *
 * Run `npm run stamp` after changing any app file, before committing.
 * `npm test` fails if this was forgotten.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import * as swAssets from './sw-assets.mjs';

function main() {
  const root = new URL('..', import.meta.url).pathname;
  const swPath = join(root, 'sw.js');
  const assets = swAssets.listAssets(root);
  const version = swAssets.contentVersion(root, assets);
  const list = ['./', ...assets].map((a) => `  '${a}',`).join('\n');
  const source = readFileSync(swPath, 'utf8')
    .replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`)
    .replace(/const ASSETS = \[[\s\S]*?\];/, `const ASSETS = [\n${list}\n];`);
  writeFileSync(swPath, source);
  console.log(`sw.js: ${assets.length} assets, VERSION ${version}`);
}

main();
