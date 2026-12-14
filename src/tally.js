// A job travels whole inside its link: { job, changes: [change] }.
// A change is { id, what, cents, state }, and its state is one of STATES.

const ID = /^[0-9a-f]{16}$/;
const MONEY = /^\d{1,7}(\.\d{1,2})?$/;
const MAX_WHAT = 140;
const MAX_CENTS = 999999999;
export const STATES = ['asked', 'approved', 'declined'];

// ---- Reading what people type ----

export function parseMoney(text) {
  const plain = text.replace(/[$,\s]/g, '');
  if (!MONEY.test(plain)) throw new Error('Enter a price, like 450 or 450.50.');
  return Math.round(Number(plain) * 100);
}

export function parseWhat(text) {
  const plain = text.trim();
  if (plain === '' || plain.length > MAX_WHAT) throw new Error('Say what is changing, in a few words.');
  return plain;
}

// ---- Links ----

const isWhat = (value) => typeof value === 'string' && value.trim() !== '' && value.length <= MAX_WHAT;
const isCents = (value) => Number.isSafeInteger(value) && Math.abs(value) <= MAX_CENTS;
const isId = (value) => typeof value === 'string' && ID.test(value);
const stateOf = (code) => (Number.isInteger(code) ? STATES[code] : undefined);
const isUnique = (ids) => new Set(ids).size === ids.length;

const pack = ({ id, what, cents, state }) => [id, what, cents, STATES.indexOf(state)];

function unpack([id, what, cents, code]) {
  const state = stateOf(code);
  if (!isId(id) || !isWhat(what) || !isCents(cents) || state === undefined) throw new Error('bad change');
  return { id, what, cents, state };
}

// JSON in base64url, so a link carries any text in link-safe characters.
function toLink(rows) {
  const bytes = new TextEncoder().encode(JSON.stringify(rows));
  const base64 = btoa(String.fromCharCode(...bytes));
  return base64.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function fromLink(text, check) {
  try {
    const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return check(JSON.parse(new TextDecoder().decode(bytes)));
  } catch (err) {
    throw new Error('This link is incomplete.', { cause: err });
  }
}

export const encode = ({ job, changes }) => toLink([job, changes.map(pack)]);

function unpackJob([job, rows]) {
  const changes = rows.map(unpack);
  const known = isUnique(changes.map(({ id }) => id));
  if (!isId(job) || !known) throw new Error('bad job');
  return { job, changes };
}

export const decode = (text) => fromLink(text, unpackJob);

// ---- A job ----

const isApproved = ({ state }) => state === 'approved';

export const approvedTotal = (changes) => changes.filter(isApproved).reduce((sum, { cents }) => sum + cents, 0);

export const addChange = (job, change) => ({ ...job, changes: [...job.changes, { ...change, state: 'asked' }] });

// Only a change still waiting takes an answer, so an answer never changes.
const answer = (change, state) => (change.state === 'asked' ? { ...change, state } : change);

export const decide = (job, id, state) => ({
  ...job,
  changes: job.changes.map((change) => (change.id === id ? answer(change, state) : change)),
});

// Two copies of one job meet by change id. A change keeps the words and price
// this copy first saw, and takes an answer only while it is still waiting.
export function merge(mine, theirs) {
  const answers = new Map(theirs.changes.map(({ id, state }) => [id, state]));
  const kept = mine.changes.map((change) => answer(change, answers.get(change.id) ?? 'asked'));
  const known = new Set(mine.changes.map(({ id }) => id));
  const added = theirs.changes.filter(({ id }) => !known.has(id));
  return { ...mine, changes: [...kept, ...added] };
}

// ---- Showing money ----

export function money(cents) {
  const size = Math.abs(cents) / 100;
  const digits = cents % 100 === 0 ? 0 : 2;
  const shown = size.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const sign = cents < 0 ? '−' : '';
  return `${sign}$${shown}`;
}
