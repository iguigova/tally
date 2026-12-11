import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as tally from '../src/tally.js';

const ID = '0123456789abcdef';
const SINK = { id: 'aaaaaaaaaaaaaaaa', what: 'Déplacer l’évier 🚰', cents: 45050, state: 'asked' };
const CREDIT = { id: 'bbbbbbbbbbbbbbbb', what: 'Cheaper tile', cents: -12000, state: 'approved' };
const MARBLE = { id: 'cccccccccccccccc', what: 'Marble', cents: 90000, state: 'declined' };
const JOB = { job: ID, home: '+15550100', pro: '', changes: [CREDIT, SINK, MARBLE] };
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
  assert.deepEqual(tally.decode(tally.encode({ ...JOB, changes: [] })), { ...JOB, changes: [] });
});

test('every text survives the link', () => {
  for (let code = 33; code < 3000; code += 1) {
    const job = { ...JOB, changes: [{ ...SINK, what: `a${String.fromCodePoint(code)}${code}` }] };
    assert.deepEqual(tally.decode(tally.encode(job)), job);
  }
});

test('a cut or forged link is refused', () => {
  const row = (change) => [ID, '', '', [change]];
  const bad = [
    'x', tally.encode(JOB).slice(0, -9), raw({}), raw(['no', '', '', []]), raw([ID, 'tel', '', []]),
    raw([ID, '', 5, []]), raw([ID, '', '', null]), raw(row(['no', 'x', 1, 0])), raw(row([ID, '', 1, 0])),
    raw(row([ID, 'x', 1.5, 0])), raw(row([ID, 'x', 1e10, 0])), raw(row([ID, 'x', 1, 3])), raw(row([ID, 'x', 1, -1])),
    raw(row([ID, 'x', 1, '1'])), raw(row([ID, 'x', 1, 'length'])), raw(row([ID, 'x', 1, 0.5])),
    raw([ID, '', '', [[ID, 'x', 1, 0], [ID, 'y', 2, 1]]]),
  ];
  for (const text of bad) assert.throws(() => tally.decode(text), /incomplete/);
});

test('each state has its place in a link', () => {
  assert.deepEqual(tally.STATES, ['asked', 'approved', 'declined']);
});

test('only approved changes count toward the total', () => {
  assert.equal(tally.approvedTotal(JOB.changes), -12000);
  assert.equal(tally.approvedTotal([]), 0);
});

test('a new change waits for an answer, after the ones before it', () => {
  const tile = { id: 'dddddddddddddddd', what: 'Tile', cents: 100 };
  assert.deepEqual(tally.addChange(JOB, tile).changes, [...JOB.changes, { ...tile, state: 'asked' }]);
});

test('an answer goes to the change waiting for it, once', () => {
  const yes = tally.decide(JOB, SINK.id, 'approved');
  assert.deepEqual(yes.changes, [CREDIT, { ...SINK, state: 'approved' }, MARBLE]);
  assert.deepEqual(tally.decide(yes, SINK.id, 'declined'), yes);
  assert.deepEqual(tally.decide(JOB, MARBLE.id, 'approved'), JOB);
  assert.equal(yes.home, JOB.home);
});

test('copies of a job meet: new changes join, waiting ones take their answer', () => {
  const tile = { id: 'dddddddddddddddd', what: 'Tile', cents: 100, state: 'asked' };
  const mine = { ...JOB, pro: '' };
  const theirs = { ...JOB, home: '', pro: '+15550123', changes: [tile, { ...SINK, state: 'approved' }] };
  const met = tally.merge(mine, theirs);
  assert.deepEqual(met.changes, [CREDIT, { ...SINK, state: 'approved' }, MARBLE, tile]);
  assert.equal(met.home, JOB.home);
  assert.equal(met.pro, '+15550123');
  assert.equal(met.job, ID);
});

test('a copy cannot change an answer, a price or the words already seen', () => {
  const forged = [{ ...CREDIT, state: 'declined', cents: 1 }, { ...SINK, what: 'Gold sink', cents: 9 }, { ...MARBLE, state: 'approved' }];
  const met = tally.merge(JOB, { ...JOB, home: '+15550999', changes: forged });
  assert.deepEqual(met, JOB);
});

// Seeded, so a failure repeats: jobs drawn from a few ids and every state.
function* jobs(count) {
  let seed = 7;
  const next = (size) => (seed = (seed * 48271) % 2147483647) % size;
  const ids = ['1111111111111111', '2222222222222222', '3333333333333333', '4444444444444444'];
  for (let n = 0; n < count; n += 1) {
    const picked = ids.filter(() => next(2) === 0);
    yield { ...JOB, changes: picked.map((id) => ({ id, what: `w${next(9)}`, cents: next(500), state: tally.STATES[next(3)] })) };
  }
}

test('meeting is idempotent, keeps every change once, and never changes an answer', () => {
  const pairs = [...jobs(400)];
  for (let i = 1; i < pairs.length; i += 1) {
    const [mine, theirs] = [pairs[i - 1], pairs[i]];
    const met = tally.merge(mine, theirs);
    const ids = met.changes.map(({ id }) => id);
    assert.deepEqual(tally.merge(mine, mine), mine);
    assert.deepEqual(tally.merge(met, theirs), met);
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(new Set(ids), new Set([...mine.changes, ...theirs.changes].map(({ id }) => id)));
    for (const change of mine.changes.filter(({ state }) => state !== 'asked')) assert.ok(met.changes.some((c) => c.id === change.id && c.state === change.state));
    assert.deepEqual(tally.decode(tally.encode(met)), met);
  }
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
  assert.throws(() => tally.decode(raw(['no', '', '', []])), (err) => err.cause.message === 'bad job');
  assert.throws(() => tally.decode(raw([ID, '', '', [['no', 'x', 1, 0]]])), (err) => err.cause.message === 'bad change');
  assert.throws(() => tally.decodeSend(raw(['', 'Pay me now', 'hi'])), (err) => err.cause.message === 'bad message');
});
