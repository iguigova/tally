// A QR code (ISO/IEC 18004) for a text: byte mode, error correction level L,
// the smallest version of 1 to 40 that holds it. The result is the grid of
// modules, true for dark, without the quiet zone around it.

const EC_PER_BLOCK = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28,
  28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
const BLOCKS = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8,
  8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25];
const VERSIONS = Array.from({ length: 40 }, (_, i) => i + 1);
const BYTE_MODE = 0b0100;
const LEVEL_L = 0b01;
const PAD = [0xec, 0x11];
const FORMAT_POLY = 0x537;
const FORMAT_XOR = 0x5412;
const VERSION_POLY = 0x1f25;
const FIELD_POLY = 0x11d;
const FINDER_LIKE = /(?=10111010000|00001011101)/g;

const MASKS = [
  (x, y) => (x + y) % 2 === 0,  // mutation: equivalent — x - y has the parity of x + y
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,  // mutation: equivalent — a - b has the parity of a + b
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,  // mutation: equivalent — a - b has the parity of a + b
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,  // mutation: equivalent — a - b has the parity of a + b
];

// ---- Sizes ----

export const sizeOf = (version) => version * 4 + 17;

function rawModules(version) {
  const plain = (16 * version + 128) * version + 64;
  if (version < 2) return plain;
  const count = Math.floor(version / 7) + 2;
  const aligned = plain - ((25 * count - 10) * count - 55);
  return version < 7 ? aligned : aligned - 36;
}

const totalCodewords = (version) => Math.floor(rawModules(version) / 8);

export const dataCodewords = (version) => totalCodewords(version) - EC_PER_BLOCK[version] * BLOCKS[version];

export function alignmentPositions(version) {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
  const last = sizeOf(version) - 7;
  return [6, ...Array.from({ length: count - 1 }, (_, i) => last - (count - 2 - i) * step)];
}

// ---- Reed-Solomon over GF(256) ----

function multiply(a, b) {
  let product = 0;
  for (let bit = 7; bit >= 0; bit -= 1) {
    product = (product << 1) ^ ((product >>> 7) * FIELD_POLY);
    product ^= ((b >>> bit) & 1) * a;
  }
  return product;
}

function divisor(degree) {
  let terms = [...Array(degree - 1).fill(0), 1];
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    const before = terms;
    terms = before.map((term, j) => multiply(term, root) ^ (before[j + 1] ?? 0));
    root = multiply(root, 2);
  }
  return terms;
}

export function errorCorrection(data, degree) {
  const by = divisor(degree);
  let rest = Array(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest[0];
    rest = [...rest.slice(1), 0].map((value, i) => value ^ multiply(by[i], factor));
  }
  return rest;
}

// ---- The data ----

const bitsOf = (value, length) => Array.from({ length }, (_, i) => (value >>> (length - 1 - i)) & 1);

const countBits = (version) => (version < 10 ? 8 : 16);

const segment = (bytes, version) =>
  [...bitsOf(BYTE_MODE, 4), ...bitsOf(bytes.length, countBits(version)), ...bytes.flatMap((byte) => bitsOf(byte, 8))];

function versionFor(bytes) {
  const version = VERSIONS.find((v) => segment(bytes, v).length <= dataCodewords(v) * 8);  // mutation: equivalent — a segment is never a whole number of bytes, so it never fills the room exactly
  if (version === undefined) throw new RangeError('This text is too long for a QR code.');
  return version;
}

const toBytes = (bits) => Array.from({ length: bits.length / 8 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));

// A byte-mode segment ends 4 bits short of a whole byte, and of the room,
// so its terminator is always exactly four zero bits.
export function codewords(bytes, version) {
  const words = toBytes([...segment(bytes, version), 0, 0, 0, 0]);
  const padding = Array.from({ length: dataCodewords(version) - words.length }, (_, i) => PAD[i % 2]);
  return [...words, ...padding];
}

function splitBlocks(data, version) {
  const count = BLOCKS[version];
  const shortCount = count - (totalCodewords(version) % count);
  const shortLength = Math.floor(totalCodewords(version) / count) - EC_PER_BLOCK[version];
  const lengths = Array.from({ length: count }, (_, i) => shortLength + (i < shortCount ? 0 : 1));
  const starts = lengths.map((_, i) => lengths.slice(0, i).reduce((sum, n) => sum + n, 0));
  return starts.map((start, i) => data.slice(start, start + lengths[i]));
}

const columns = (rows) => Array.from({ length: Math.max(...rows.map((row) => row.length)) }, (_, i) =>
  rows.filter((row) => i < row.length).map((row) => row[i])).flat();

function interleave(data, version) {
  const blocks = splitBlocks(data, version);
  const checks = blocks.map((block) => errorCorrection(block, EC_PER_BLOCK[version]));
  return [...columns(blocks), ...columns(checks)];
}

// ---- The grid ----

const blank = (size) => Array.from({ length: size }, () => Array(size).fill(false));  // mutation: equivalent — every module is drawn, as a pattern or as data

const newGrid = (version) => ({ size: sizeOf(version), dark: blank(sizeOf(version)), fixed: blank(sizeOf(version)) });

function set(grid, x, y, dark) {
  grid.dark[y][x] = dark;
  grid.fixed[y][x] = true;
}

const inside = (grid, x, y) => x >= 0 && y >= 0 && x < grid.size && y < grid.size;  // mutation: equivalent — dropping x >= 0 sets a "-1" property no row reads

function drawSquare(grid, cx, cy, radius, darkAt) {
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const ring = Math.max(Math.abs(dx), Math.abs(dy));
      if (inside(grid, cx + dx, cy + dy)) set(grid, cx + dx, cy + dy, darkAt(ring));
    }
  }
}

function drawTiming(grid) {
  for (let i = 0; i < grid.size; i += 1) {
    set(grid, 6, i, i % 2 === 0);
    set(grid, i, 6, i % 2 === 0);
  }
}

function drawFinders(grid) {
  const far = grid.size - 4;
  for (const [x, y] of [[3, 3], [far, 3], [3, far]]) drawSquare(grid, x, y, 4, (ring) => ring !== 2 && ring !== 4);
}

function drawAlignments(grid, version) {
  const spots = alignmentPositions(version);
  const last = spots.length - 1;
  const nearFinder = (i, j) => (i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0);
  spots.forEach((y, i) => spots.forEach((x, j) => {
    if (!nearFinder(i, j)) drawSquare(grid, x, y, 2, (ring) => ring !== 1);
  }));
}

const remainder = (value, bits, poly) => {
  let rest = value << bits;
  for (let bit = 31 - Math.clz32(rest); bit >= bits; bit -= 1) {
    if ((rest >>> bit) & 1) rest ^= poly << (bit - bits);
  }
  return rest;
};

export function formatBits(mask) {
  const data = (LEVEL_L << 3) | mask;
  return ((data << 10) | remainder(data, 10, FORMAT_POLY)) ^ FORMAT_XOR;
}

export const versionBits = (version) => (version << 12) | remainder(version, 12, VERSION_POLY);

function drawFormat(grid, mask) {
  const bits = formatBits(mask);
  const bit = (i) => ((bits >>> i) & 1) === 1;
  for (let i = 0; i < 6; i += 1) set(grid, 8, i, bit(i));
  set(grid, 8, 7, bit(6));
  set(grid, 8, 8, bit(7));
  set(grid, 7, 8, bit(8));
  for (let i = 9; i < 15; i += 1) set(grid, 14 - i, 8, bit(i));  // mutation: equivalent — i = 15 sets a "-1" property no row reads
  for (let i = 0; i < 8; i += 1) set(grid, grid.size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i += 1) set(grid, 8, grid.size - 15 + i, bit(i));
  set(grid, 8, grid.size - 8, true);
}

function drawVersion(grid, version) {
  if (version < 7) return;
  const bits = versionBits(version);
  for (let i = 0; i < 18; i += 1) {
    const dark = ((bits >>> i) & 1) === 1;
    const along = grid.size - 11 + (i % 3);
    const across = Math.floor(i / 3);
    set(grid, along, across, dark);
    set(grid, across, along, dark);
  }
}

// The data snakes up and down in two-module columns from the right edge,
// stepping over the vertical timing line and every fixed module.
function dataSpots(grid) {
  const spots = [];
  for (let right = grid.size - 1; right >= 1; right -= right === 8 ? 3 : 2) {
    const upward = ((right + 1) & 2) === 0;
    for (let step = 0; step < grid.size; step += 1) {
      const y = upward ? grid.size - 1 - step : step;
      for (const x of [right, right - 1]) if (!grid.fixed[y][x]) spots.push([x, y]);
    }
  }
  return spots;
}

function drawData(grid, words) {
  const bits = words.flatMap((word) => bitsOf(word, 8));
  dataSpots(grid).forEach(([x, y], i) => { grid.dark[y][x] = bits[i] === 1; });
  return grid;
}

function layout(version, words) {
  const grid = newGrid(version);
  drawTiming(grid);
  drawFinders(grid);
  drawAlignments(grid, version);
  drawFormat(grid, 0);
  drawVersion(grid, version);
  return drawData(grid, words);
}

function masked(grid, mask) {
  const flip = MASKS[mask];
  const dark = grid.dark.map((row, y) => row.map((on, x) => on !== (!grid.fixed[y][x] && flip(x, y))));
  const result = { ...grid, dark };
  drawFormat(result, mask);
  return dark;
}

// ---- Choosing the mask that scans best ----

function runPenalty(line) {
  let score = 0;
  let run = 1;
  for (let i = 1; i <= line.length; i += 1) {
    if (line[i] === line[i - 1]) {
      run += 1;
    } else {
      score += run >= 5 ? run - 2 : 0;
      run = 1;
    }
  }
  return score;
}

const finderPenalty = (line) => (line.map(Number).join('').match(FINDER_LIKE) ?? []).length * 40;

function boxPenalty(dark) {
  let score = 0;
  for (let y = 1; y < dark.length; y += 1) {
    for (let x = 1; x < dark.length; x += 1) {  // mutation: equivalent — a module past the edge is undefined and matches no colour
      const on = dark[y][x];
      if (on === dark[y - 1][x] && on === dark[y][x - 1] && on === dark[y - 1][x - 1]) score += 3;
    }
  }
  return score;
}

function balancePenalty(dark) {
  const total = dark.length ** 2;
  const lit = dark.flat().filter(Boolean).length;
  return (Math.ceil(Math.abs(lit * 20 - total * 10) / total) - 1) * 10;
}

export function penalty(dark) {
  const lines = [...dark, ...dark.map((_, x) => dark.map((row) => row[x]))];
  const perLine = lines.reduce((sum, line) => sum + runPenalty(line) + finderPenalty(line), 0);
  return perLine + boxPenalty(dark) + balancePenalty(dark);
}

// ---- The code ----

// The code under each of the eight masks, in mask order.
export function everyMask(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const version = versionFor(bytes);
  const grid = layout(version, interleave(codewords(bytes, version), version));
  return MASKS.map((_, mask) => masked(grid, mask));
}

export function qr(text) {
  const options = everyMask(text);
  const scores = options.map(penalty);
  return options[scores.indexOf(Math.min(...scores))];
}

// An SVG path drawing each dark module as a unit square, offset by the margin.
export const svgPath = (dark, margin) =>
  dark.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x + margin} ${y + margin}h1v1h-1z`] : []))).join('');

const QUIET_ZONE = 4;

// What an SVG needs to show the code for a text, quiet zone included.
export function svgCode(text) {
  const dark = qr(text);
  const side = dark.length + QUIET_ZONE * 2;
  return { viewBox: `0 0 ${side} ${side}`, path: svgPath(dark, QUIET_ZONE) };
}
