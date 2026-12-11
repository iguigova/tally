// Writes qr-reference.json, the fingerprints test/qr.test.js holds src/qr.js to.
//
// Each fingerprint is of a code drawn by an independent encoder, the npm
// package qrcode 1.5.4, under one forced mask. It is a test-time tool, and the
// package is installed outside the repository so that Tally depends on nothing:
//
//   npm install --prefix /tmp/qrref qrcode@1.5.4
//   node test/fixtures/qr-reference.js /tmp/qrref/node_modules/qrcode test/fixtures/qr-reference.json

import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Versions 1, 3, 7, 12 and 20: one block, then the first version bits,
// blocks of two lengths, a 16-bit count and several alignment patterns.
const TEXTS = [
  'Tally',
  'SMSTO::Change to the job: tile, $450.',
  `SMSTO::${'Change to the job: tile, $450. '.repeat(4)}Thanks!`,
  'Déplacer l’évier 🚰 '.repeat(13),
  `SMSTO:+15550100:${'Approved: sink, $450.50. '.repeat(33)}`,
];
const MASKS = [0, 1, 2, 3, 4, 5, 6, 7];

const [packagePath, outPath] = process.argv.slice(2);
const QRCode = createRequire(import.meta.url)(resolve(packagePath));

function fingerprint({ size, data }) {
  const bits = Array.from(data.subarray(0, size * size), (dark) => (dark ? '1' : '0')).join('');
  return createHash('sha256').update(bits).digest('hex').slice(0, 16);
}

const drawn = (text, mask) => QRCode.create(
  [{ data: new TextEncoder().encode(text), mode: 'byte' }],
  { errorCorrectionLevel: 'L', maskPattern: mask },
);

function reference(text) {
  const codes = MASKS.map((mask) => drawn(text, mask));
  return { version: codes[0].version, text, masks: codes.map((code) => fingerprint(code.modules)) };
}

writeFileSync(outPath, `${JSON.stringify(TEXTS.map(reference), null, 2)}\n`);
