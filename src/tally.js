// A job travels whole inside its link:
// { job, home, pro, approved: [change], ask: change or null }
// home and pro are phone numbers or "". A change is { id, what, cents }.

const ID = /^[0-9a-f]{16}$/;
const PHONE = /^(\+?\d{7,15})?$/;
const MONEY = /^\d{1,7}(\.\d{1,2})?$/;
const MAX_WHAT = 140;
const MAX_CENTS = 999999999;

// ---- Reading what people type ----

export function parseMoney(text) {
  const plain = text.replace(/[$,\s]/g, '');
  if (!MONEY.test(plain)) throw new Error('Enter a price, like 450 or 450.50.');
  return Math.round(Number(plain) * 100);
}

export function parsePhone(text) {
  const plain = text.replace(/[\s().-]/g, '');
  if (!PHONE.test(plain)) throw new Error('Check the phone number, or leave it empty.');
  return plain;
}

export function parseWhat(text) {
  const plain = text.trim();
  if (plain === '' || plain.length > MAX_WHAT) throw new Error('Say what is changing, in a few words.');
  return plain;
}

// ---- Links ----

const isPhone = (value) => typeof value === 'string' && PHONE.test(value);
const isWhat = (value) => typeof value === 'string' && value.trim() !== '' && value.length <= MAX_WHAT;
const isCents = (value) => Number.isSafeInteger(value) && Math.abs(value) <= MAX_CENTS;
const isId = (value) => typeof value === 'string' && ID.test(value);

const pack = ({ id, what, cents }) => [id, what, cents];

function unpack(row) {
  const [id, what, cents] = row;
  if (!isId(id) || !isWhat(what) || !isCents(cents)) throw new Error('bad change');
  return { id, what, cents };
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

export const encode = ({ job, home, pro, approved, ask }) =>
  toLink([job, home, pro, approved.map(pack), ask && pack(ask)]);

function unpackJob([job, home, pro, approved, ask]) {
  if (!isId(job) || !isPhone(home) || !isPhone(pro)) throw new Error('bad job');
  return { job, home, pro, approved: approved.map(unpack), ask: ask && unpack(ask) };
}

export const decode = (text) => fromLink(text, unpackJob);

// ---- A job ----

export const total = (changes) => changes.reduce((sum, { cents }) => sum + cents, 0);

export function approve(job) {
  const known = job.approved.some(({ id }) => id === job.ask.id);
  const approved = known ? job.approved : [...job.approved, job.ask];
  return { ...job, approved, ask: null };
}

export const decline = (job) => ({ ...job, ask: null });

// ---- Texts ----

export function money(cents) {
  const size = Math.abs(cents) / 100;
  const digits = cents % 100 === 0 ? 0 : 2;
  const shown = size.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const sign = cents < 0 ? '−' : '';
  return `${sign}$${shown}`;
}

export const inviteText = (url) =>
  `Hi! If anything changes on our job, could you send me the price here before starting on it? It takes a few seconds, and there's nothing to install: ${url}`;

export const askText = ({ what, cents }, url) =>
  `Change to the job: ${what}, ${money(cents)}. Tap to approve: ${url}`;

export const approvedText = ({ what, cents }, sum, url) =>
  `Approved: ${what}, ${money(cents)}. Changes so far: ${money(sum)}. For the next change: ${url}`;

export const declinedText = ({ what, cents }, sum, url) =>
  `Not approved: ${what}, ${money(cents)}. Changes so far: ${money(sum)}. For the next change: ${url}`;

export const SUBJECTS = {
  invite: 'Prices for changes on our job',
  ask: 'A change to approve',
  approved: 'Change approved',
  declined: 'Change not approved',
};

// ---- Sending, the same message three ways ----

// iOS needs the "&" and Android ignores it (RFC 5724 allows both).
export const smsLink = (phone, body) => `sms:${phone}?&body=${encodeURIComponent(body)}`;

// No address: the sender picks one in their mail app (RFC 6068).
export const mailLink = (subject, body) =>
  `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

// A message to send, carried in a link so that a phone can send what a computer wrote.
export const encodeSend = ({ to, subject, body }) => toLink([to, subject, body]);

function unpackSend([to, subject, body]) {
  const known = Object.values(SUBJECTS).includes(subject);
  if (!isPhone(to) || !known || typeof body !== 'string' || body === '') throw new Error('bad message');
  return { to, subject, body };
}

export const decodeSend = (text) => fromLink(text, unpackSend);
