import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as tally from '../src/tally.js';

const ID = '0123456789abcdef';
const SINK = { id: 'aaaaaaaaaaaaaaaa', what: 'Déplacer l’évier 🚰', cents: 45050 };
const CREDIT = { id: 'bbbbbbbbbbbbbbbb', what: 'Cheaper tile', cents: -12000 };
const JOB = { job: ID, home: '+15550100', pro: '', approved: [CREDIT], ask: SINK };
const raw = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

test('prices read as cents', () => {
  for (const [text, cents] of [['450', 45000], ['$1,250.50', 125050], ['0', 0], ['1.1', 110], [' 19.99 ', 1999]]) {
    assert.equal(tally.parseMoney(text), cents);
  }
});

test('anything else is not a price', () => {
  for (const text of ['', 'abc', '-5', '1.234', '1e3', '12345678', '5x']) {
    assert.throws(() => tally.parseMoney(text), /price/);
  }
});

test('a phone number loses its punctuation and may be empty', () => {
  assert.equal(tally.parsePhone('+1 (555) 010-0123'), '+15550100123');
  assert.equal(tally.parsePhone(''), '');
  for (const text of ['123', 'call me', '5550100?body=x']) assert.throws(() => tally.parsePhone(text), /phone/);
});

test('a change needs a few words', () => {
  assert.equal(tally.parseWhat('  sink '), 'sink');
  for (const text of ['', '  ', 'x'.repeat(141)]) assert.throws(() => tally.parseWhat(text), /few words/);
});

test('a link carries the whole job, using only link-safe characters', () => {
  const text = tally.encode(JOB);
  assert.match(text, /^[\w-]+$/);
  assert.deepEqual(tally.decode(text), JOB);
  assert.deepEqual(tally.decode(tally.encode({ ...JOB, ask: null })), { ...JOB, ask: null });
});

test('every text survives the link', () => {
  for (let code = 33; code < 3000; code += 1) {
    const job = { ...JOB, ask: { ...SINK, what: `a${String.fromCodePoint(code)}${code}` } };
    assert.deepEqual(tally.decode(tally.encode(job)), job);
  }
});

test('a cut or forged link is refused', () => {
  const bad = [
    'x', tally.encode(JOB).slice(0, -9), raw({}), raw(['no', '', '', [], null]), raw([ID, 'tel', '', [], null]),
    raw([ID, '', 5, [], null]), raw([ID, '', '', null, null]), raw([ID, '', '', [['no', 'x', 1]], null]),
    raw([ID, '', '', [], [ID, '', 1]]), raw([ID, '', '', [], [ID, 'x', 1.5]]), raw([ID, '', '', [], [ID, 'x', 1e10]]),
  ];
  for (const text of bad) assert.throws(() => tally.decode(text), /incomplete/);
});

test('only an approved change counts, and only once', () => {
  const yes = tally.approve(JOB);
  assert.equal(tally.total(yes.approved), 33050);
  assert.equal(yes.ask, null);
  assert.equal(tally.total(tally.approve({ ...yes, ask: SINK }).approved), 33050);
  assert.deepEqual(tally.decline(JOB), { ...JOB, ask: null });
});

test('money shows cents only when there are some', () => {
  assert.equal(tally.money(125000), '$1,250');
  assert.equal(tally.money(45050), '$450.50');
  assert.equal(tally.money(-12000), '−$120');
});

test('the texts say what happened and end with the link', () => {
  assert.match(tally.inviteText('URL'), /URL$/);
  assert.equal(tally.askText(CREDIT, 'URL'), 'Change to the job: Cheaper tile, −$120. Tap to approve: URL');
  assert.equal(tally.approvedText(CREDIT, 100, 'URL'), 'Approved: Cheaper tile, −$120. Changes so far: $1. For the next change: URL');
  assert.equal(tally.declinedText(CREDIT, 0, 'URL'), 'Not approved: Cheaper tile, −$120. Changes so far: $0. For the next change: URL');
});

test('a text opens addressed and written', () => {
  assert.equal(tally.smsLink('+15550100', 'a & b#c'), 'sms:+15550100?&body=a%20%26%20b%23c');
  assert.equal(tally.smsLink('', 'hi'), 'sms:?&body=hi');
});

test('an email opens with its subject and the message, for any address', () => {
  assert.equal(tally.mailLink('A change to approve', 'a & b#c?\n'), 'mailto:?subject=A%20change%20to%20approve&body=a%20%26%20b%23c%3F%0A');
});

const MESSAGE = { to: '+15550100', subject: tally.SUBJECTS.ask, body: `Change to the job: ${SINK.what}. https://x/#abc_-` };

test('a message to send survives its link, in link-safe characters', () => {
  const text = tally.encodeSend(MESSAGE);
  assert.match(text, /^[\w-]+$/);
  assert.deepEqual(tally.decodeSend(text), MESSAGE);
  for (const subject of Object.values(tally.SUBJECTS)) {
    const message = { ...MESSAGE, to: '', subject };
    assert.deepEqual(tally.decodeSend(tally.encodeSend(message)), message);
  }
});

test('a cut or forged message is refused', () => {
  const { subject } = MESSAGE;
  const bad = [
    'x', tally.encodeSend(MESSAGE).slice(0, -9), raw({}), raw(['tel', subject, 'hi']), raw([5, subject, 'hi']),
    raw(['', 'Pay me now', 'hi']), raw(['', subject, '']), raw(['', subject, 5]),
  ];
  for (const text of bad) assert.throws(() => tally.decodeSend(text), /incomplete/);
});

test('each kind of message has its own subject', () => {
  assert.deepEqual(tally.SUBJECTS, {
    invite: 'Prices for changes on our job',
    ask: 'A change to approve',
    approved: 'Change approved',
    declined: 'Change not approved',
  });
});

test('a refused link keeps the reason it was refused', () => {
  assert.throws(() => tally.decode(raw(['no', '', '', [], null])), (err) => err.cause.message === 'bad job');
  assert.throws(() => tally.decodeSend(raw(['', 'Pay me now', 'hi'])), (err) => err.cause.message === 'bad message');
});
