import { addChange, approvedTotal, decide, decode, encode, merge, money, parseMoney, parseWhat } from './tally.js';

const $ = (id) => document.getElementById(id);
const SCREENS = ['start', 'job', 'broken'];

// A link says whom it opens for: the homeowner or the contractor.
const LINK = /^(home|pro)\.(.*)$/s;

// Each side sends the other side's link, and keeps its own page.
const OTHER = { home: 'pro', pro: 'home' };
const THEM = { home: 'your contractor', pro: 'the homeowner' };
const TITLES = { home: 'Your job', pro: 'Changes on this job' };
const INTROS = {
  home: 'Your contractor adds each change and its price. You approve it here before the work starts.',
  pro: 'Add each change and its price before starting on it. The homeowner approves it on their own page.',
};
const LINK_TITLES = { home: 'Your contractor’s link', pro: 'The homeowner’s link' };
const RULES = {
  home: 'Copy it and send it to your contractor, by text or email. After each answer, send it again: the link carries your answers.',
  pro: 'After each change you add, copy this link and send it to the homeowner, by text or email. The link carries your changes.',
};
const ELSEWHERE = {
  home: 'That link is the one for your contractor. This is your page for the job.',
  pro: 'That link is the one for the homeowner. This is your page for the job.',
};
const ANSWERED = { approved: 'Approved', declined: 'Not approved' };
const BUTTONS = { approved: { label: 'Approve', style: 'big' }, declined: { label: 'No', style: 'plain' } };

const newId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const urlOf = (side, job) => `${location.origin}${location.pathname}#${side}.${encode(job)}`;

// ---- What this device remembers: which side it is on, and its copy of each job ----

const memory = new Map();
const NOTHING = {};

function recall(id) {
  const key = `tally:${id}`;
  try {
    return JSON.parse(localStorage.getItem(key)) ?? memory.get(key) ?? NOTHING;
  } catch {
    return memory.get(key) ?? NOTHING;
  }
}

function keep(side, job) {
  const key = `tally:${job.job}`;
  memory.set(key, { side, job });
  try {
    localStorage.setItem(key, JSON.stringify({ side, job }));
  } catch {
    console.warn('This browser keeps nothing, so Tally goes by the link.');
  }
  return job;
}

// ---- Screens ----

function show(name) {
  for (const screen of SCREENS) $(screen).hidden = screen !== name;
  $(`${name}-title`).focus();
  scrollTo(0, 0);
}

const element = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text });

function stateText(side, job, change) {
  if (change.state !== 'asked') return ANSWERED[change.state];
  if (side === 'pro') return 'Waiting for an answer.';
  const after = approvedTotal(decide(job, change.id, 'approved').changes);
  return `Waiting for your answer. If you approve, changes come to ${money(after)} in all.`;
}

function answerButton(job, change, state) {
  const { label, style } = BUTTONS[state];
  const button = element('button', style, label);
  button.type = 'button';
  button.setAttribute('aria-label', `${label}: ${change.what}, ${money(change.cents)}`);
  button.onclick = () => answer(job, change, state);
  return button;
}

function changeRow(side, job, change) {
  const line = element('p', 'line', '');
  line.append(element('span', '', change.what), element('span', '', money(change.cents)));
  const row = element('li', '', '');
  row.append(line, element('p', 'state', stateText(side, job, change)));
  if (side === 'home' && change.state === 'asked') row.append(answerButton(job, change, 'approved'), answerButton(job, change, 'declined'));
  return row;
}

function showLink(side, job, updated) {
  $('link-title').textContent = LINK_TITLES[side];
  $('link-rule').textContent = RULES[side];
  $('link-text').textContent = urlOf(OTHER[side], job);
  $('link-copy').onclick = () => copy(side);
  $('link-status').textContent = updated ? `Updated. Copy the link again and send it to ${THEM[side]}.` : '';
}

// One page per side: the link for the other side, the whole job, and what this side can do next.
// The address bar holds this side's own link, so reloading or bookmarking keeps the page.
function showJob(side, job, { elsewhere = false, updated = false } = {}) {
  history.replaceState(null, '', urlOf(side, job));
  $('job-title').textContent = TITLES[side];
  $('job-note').textContent = ELSEWHERE[side];
  $('job-note').hidden = !elsewhere;
  $('job-intro').textContent = INTROS[side];
  $('job-total').textContent = money(approvedTotal(job.changes));
  $('job-list').replaceChildren(...job.changes.map((change) => changeRow(side, job, change)));
  $('job-empty').hidden = job.changes.length > 0;
  $('propose-form').hidden = side !== 'pro';
  readyPropose(job);
  show('job');
  showLink(side, job, updated);
}

async function copy(side) {
  try {
    await navigator.clipboard.writeText($('link-text').textContent);
    $('link-status').textContent = `Copied. Paste it into a text or email to ${THEM[side]}.`;
  } catch {
    $('link-status').textContent = 'Copying is blocked here. Press and hold the link to copy it.';
  }
}

// ---- The homeowner starts ----

const start = () => showJob('home', keep('home', { job: newId(), changes: [] }));

// ---- The contractor adds a change ----

function failing(form, work) {
  const error = form.querySelector('[role="alert"]');
  error.textContent = '';
  for (const input of form.querySelectorAll('[aria-invalid]')) input.removeAttribute('aria-invalid');
  try {
    work();
  } catch (err) {
    error.textContent = err.message;
  }
}

function read(input, parse) {
  try {
    return parse(input.value);
  } catch (err) {
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    throw err;
  }
}

function readyPropose(job) {
  $('propose-form').reset();
  $('propose-form').onsubmit = (event) => {
    event.preventDefault();
    failing($('propose-form'), () => propose(job));
  };
}

function propose(job) {
  const what = read($('propose-what'), parseWhat);
  const size = read($('propose-price'), parseMoney);
  const change = { id: newId(), what, cents: $('propose-off').checked ? -size : size };
  showJob('pro', keep('pro', addChange(job, change)), { updated: true });
}

// ---- The homeowner answers ----

const answer = (job, change, state) => showJob('home', keep('home', decide(job, change.id, state)), { updated: true });

// ---- Which page a link opens ----

// A device stays on the side it first took; a link for the other side shows this side's page.
function openJob(linkSide, text) {
  const theirs = decode(text);
  const { side = linkSide, job: mine } = recall(theirs.job);
  showJob(side, keep(side, mine ? merge(mine, theirs) : theirs), { elsewhere: side !== linkSide });
}

function openLink(text) {
  const [, side, rest] = text.match(LINK) ?? [];
  if (side === undefined) throw new Error('not a Tally link');  // mutation: equivalent — without it, decode refuses the missing text and the page shows the same screen
  return openJob(side, rest);
}

function open() {
  const text = location.hash.slice(1);
  if (text === '') return show('start');
  try {
    return openLink(text);
  } catch (err) {
    console.error(err);
    return show('broken');
  }
}

$('start-button').addEventListener('click', start);
addEventListener('hashchange', open);
open();
