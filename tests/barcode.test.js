import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as barcode from '../js/lib/barcode.js';

test('upcEToUpcA expands each UPC-E pattern', () => {
  // Last data digit 5-9: manufacturer has 5 digits.
  assert.equal(barcode.upcEToUpcA('01234565'), '012345000065');
  // Last data digit 0-2.
  assert.equal(barcode.upcEToUpcA('04252614'), '042100005264');
  // Last data digit 3.
  assert.equal(barcode.upcEToUpcA('01234531'), '012300000451');
  // Last data digit 4.
  assert.equal(barcode.upcEToUpcA('01234542'), '012340000052');
});

test('upcEToUpcA rejects non-UPC-E input', () => {
  assert.equal(barcode.upcEToUpcA('21234565'), null);
  assert.equal(barcode.upcEToUpcA('1234567'), null);
  assert.equal(barcode.upcEToUpcA('abcdefgh'), null);
});
