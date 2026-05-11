import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { convertColor, contrastRatio, parseColor, rgbToHex } from '../src/server.js';

test('parses 6-digit hex', () => {
  const r = convertColor('#ff8800');
  assert.equal(r.hex, '#ff8800');
  assert.deepEqual(r.rgb, { r: 255, g: 136, b: 0 });
});

test('parses 3-digit hex', () => {
  const r = convertColor('#f80');
  assert.equal(r.hex, '#ff8800');
});

test('parses rgb()', () => {
  const r = convertColor('rgb(255, 136, 0)');
  assert.equal(r.hex, '#ff8800');
});

test('parses hsl()', () => {
  const r = convertColor('hsl(0, 100%, 50%)');
  assert.equal(r.hex, '#ff0000');
});

test('rgbToHex zero-pads', () => {
  assert.equal(rgbToHex({ r: 0, g: 0, b: 0 }), '#000000');
  assert.equal(rgbToHex({ r: 1, g: 2, b: 3 }), '#010203');
});

test('contrast: black on white is 21:1', () => {
  const r = contrastRatio('#000000', '#ffffff');
  assert.equal(r.ratio, 21);
  assert.equal(r.aaa_normal, true);
});

test('contrast: identical colors are 1:1', () => {
  const r = contrastRatio('#888888', '#888888');
  assert.equal(r.ratio, 1);
  assert.equal(r.aa_normal, false);
});

test('contrast: AA-borderline pair', () => {
  const r = contrastRatio('#767676', '#ffffff');
  // ~4.54:1 — passes AA normal, fails AAA normal.
  assert.ok(r.ratio >= 4.5);
  assert.ok(r.ratio < 7);
  assert.equal(r.aa_normal, true);
  assert.equal(r.aaa_normal, false);
});

test('rejects garbage input', () => {
  assert.throws(() => parseColor('not a color'));
});
