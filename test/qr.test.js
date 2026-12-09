import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as code from '../src/qr.js';

const REFERENCE = JSON.parse(readFileSync(new URL('fixtures/qr-reference.json', import.meta.url)));
const fingerprint = (dark) => createHash('sha256').update(dark.flat().map(Number).join('')).digest('hex').slice(0, 16);

const FINDER = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'];
const bits = (rows) => rows.map((row) => [...row].map((char) => char === '1'));
const corner = (dark, x, y) => dark.slice(y, y + 7).map((row) => row.slice(x, x + 7));

test('error correction matches the standard’s worked example', () => {
  const data = [0x10, 0x20, 0x0c, 0x56, 0x61, 0x80, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11];
  const check = [0xa5, 0x24, 0xd4, 0xc1, 0xed, 0x36, 0xc7, 0x87, 0x2c, 0x55];
  assert.deepEqual(code.errorCorrection(data, 10), check);
});

test('format bits match the standard’s table for level L', () => {
  const table = [
    '111011111000100', '111001011110011', '111110110101010', '111100010011101',
    '110011000101111', '110001100011000', '110110001000001', '110100101110110',
  ];
  table.forEach((row, mask) => assert.equal(code.formatBits(mask), parseInt(row, 2)));
});

test('version bits match the standard’s table', () => {
  assert.equal(code.versionBits(7), 0b000111110010010100);
  assert.equal(code.versionBits(21), 0b010101011010000011);
  assert.equal(code.versionBits(40), 0b101000110001101001);
});

test('alignment patterns sit where the standard puts them', () => {
  assert.deepEqual(code.alignmentPositions(1), []);
  assert.deepEqual(code.alignmentPositions(2), [6, 18]);
  assert.deepEqual(code.alignmentPositions(7), [6, 22, 38]);
  assert.deepEqual(code.alignmentPositions(14), [6, 26, 46, 66]);
  assert.deepEqual(code.alignmentPositions(32), [6, 34, 60, 86, 112, 138]);
  assert.deepEqual(code.alignmentPositions(36), [6, 24, 50, 76, 102, 128, 154]);
  assert.deepEqual(code.alignmentPositions(40), [6, 30, 58, 86, 114, 142, 170]);
});

test('each version holds what the standard says at level L', () => {
  for (const [version, words] of [[1, 19], [2, 34], [6, 136], [7, 156], [10, 274], [20, 861], [40, 2956]]) {
    assert.equal(code.dataCodewords(version), words);
  }
});

test('a code picks the smallest version that holds the text', () => {
  for (const [length, size] of [[1, 21], [17, 21], [18, 25], [271, 57], [272, 61], [2953, 177]]) {
    assert.equal(code.qr('a'.repeat(length)).length, size);
  }
});

test('every mask draws the same modules as an independent encoder', () => {
  for (const { version, text, masks } of REFERENCE) {
    const drawn = code.everyMask(text);
    assert.equal(drawn[0].length, code.sizeOf(version));
    assert.deepEqual(drawn.map(fingerprint), masks, `version ${version}`);
  }
});

test('the code shown is the mask with the lowest penalty', () => {
  for (const { text } of REFERENCE) {
    const scores = code.everyMask(text).map(code.penalty);
    assert.equal(code.penalty(code.qr(text)), Math.min(...scores));
    assert.ok(new Set(scores).size > 1);
  }
});

test('a text too long for any version is refused', () => {
  assert.throws(() => code.qr('a'.repeat(2954)), { name: 'RangeError', message: 'This text is too long for a QR code.' });
});

test('every code has its three finder patterns and its timing lines', () => {
  for (const text of ['Tally', 'é'.repeat(400)]) {
    const dark = code.qr(text);
    const far = dark.length - 7;
    for (const [x, y] of [[0, 0], [far, 0], [0, far]]) assert.deepEqual(corner(dark, x, y), bits(FINDER));
    const timing = dark[6].slice(8, -8);
    assert.deepEqual(timing, timing.map((_, i) => i % 2 === 0));
  }
});

test('the penalty counts long runs, solid boxes, finder look-alikes and imbalance', () => {
  const checker = (size) => Array.from({ length: size }, (_, y) => Array.from({ length: size }, (__, x) => (x + y) % 2 === 0));
  const plain = Array.from({ length: 5 }, () => Array(5).fill(false));
  const lookAlike = [bits(['10111010000'])[0], ...checker(11).slice(1)];
  assert.equal(code.penalty(checker(5)), 0);
  assert.equal(code.penalty(plain), 10 * 3 + 16 * 3 + 90);
  assert.equal(code.penalty(lookAlike), 40);
  assert.equal(code.penalty(bits(['10', '11'])), 40);
  assert.equal(code.penalty(bits(['11', '01'])), 40);
  assert.equal(code.penalty(bits(['01', '11'])), 40);
});

test('the data ends in a 4-bit terminator, then alternating pad bytes', () => {
  const tally = [0x40, 0x55, 0x46, 0x16, 0xc6, 0xc7, 0x90, ...Array.from({ length: 12 }, (_, i) => (i % 2 ? 0x11 : 0xec))];
  assert.deepEqual(code.codewords([...Buffer.from('Tally')], 1), tally);
});

test('the drawing has one square per dark module', () => {
  assert.equal(code.svgPath([[true, false], [false, true]], 4), 'M4 4h1v1h-1zM5 5h1v1h-1z');
});

test('an SVG of a code leaves a quiet zone of four modules on every side', () => {
  const { viewBox, path } = code.svgCode('Tally');
  assert.equal(viewBox, '0 0 29 29');
  assert.equal(path, code.svgPath(code.qr('Tally'), 4));
  assert.ok(path.startsWith('M4 4h1v1h-1z'));
});
