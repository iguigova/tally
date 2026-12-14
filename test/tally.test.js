import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as tally from '../src/tally.js';

const ID = '0123456789abcdef';
const SINK = { id: 'aaaaaaaaaaaaaaaa', what: 'Déplacer l’évier 🚰', cents: 45050, state: 'asked' };
const CREDIT = { id: 'bbbbbbbbbbbbbbbb', what: 'Cheaper tile', cents: -12000, state: 'approved' };
const MARBLE = { id: 'cccccccccccccccc', what: 'Marble', cents: 90000, state: 'declined' };
const JOB = { job: ID, changes: [CREDIT, SINK, MARBLE] };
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
  const row = (change) => [ID, [change]];
  const bad = [
    'x', tally.encode(JOB).slice(0, -9), raw({}), raw(['no', []]), raw([ID, null]), raw([ID, '', '', []]), raw(row(['no', 'x', 1, 0])), raw(row([ID, '', 1, 0])),
    raw(row([ID, 'x', 1.5, 0])), raw(row([ID, 'x', 1e10, 0])), raw(row([ID, 'x', 1, 3])), raw(row([ID, 'x', 1, -1])),
    raw(row([ID, 'x', 1, '1'])), raw(row([ID, 'x', 1, 'length'])), raw(row([ID, 'x', 1, 0.5])),
    raw([ID, [[ID, 'x', 1, 0], [ID, 'y', 2, 1]]]),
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
  assert.equal(yes.job, JOB.job);
});

test('copies of a job meet: new changes join, waiting ones take their answer', () => {
  const tile = { id: 'dddddddddddddddd', what: 'Tile', cents: 100, state: 'asked' };
  const met = tally.merge(JOB, { ...JOB, changes: [tile, { ...SINK, state: 'approved' }] });
  assert.deepEqual(met.changes, [CREDIT, { ...SINK, state: 'approved' }, MARBLE, tile]);
  assert.equal(met.job, ID);
});

test('a copy cannot change an answer, a price or the words already seen', () => {
  const forged = [{ ...CREDIT, state: 'declined', cents: 1 }, { ...SINK, what: 'Gold sink', cents: 9 }, { ...MARBLE, state: 'approved' }];
  const met = tally.merge(JOB, { ...JOB, changes: forged });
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

test('a refused link keeps the reason it was refused', () => {
  assert.throws(() => tally.decode(raw(['no', []])), (err) => err.cause.message === 'bad job');
  assert.throws(() => tally.decode(raw([ID, [['no', 'x', 1, 0]]])), (err) => err.cause.message === 'bad change');
});
