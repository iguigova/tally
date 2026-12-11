import {
  SUBJECTS, addChange, approvedText, approvedTotal, askText, declinedText, decide, decode, decodeSend, encode,
  encodeSend, inviteText, mailLink, merge, money, parseMoney, parsePhone, parseWhat, smsLink,
} from './tally.js';
import { svgCode } from './qr.js';

const $ = (id) => document.getElementById(id);
const SCREENS = ['start', 'job', 'ready', 'broken'];

// A link says whom it opens for: the homeowner, the contractor, or a message to send.
const LINK = /^(home|pro|send)\.(.*)$/s;

const TITLES = { home: 'Your job', pro: 'Changes on this job' };
const INTROS = {
  home: 'Your contractor sends the price of each change from their link. It comes here for you to approve before the work starts.',
  pro: 'Send the price of each change before starting on it. The homeowner approves it from their link.',
};
const ELSEWHERE = {
  home: 'That link is the one for your contractor. This is your page for the job.',
  pro: 'That link is the one for the homeowner. This is your page for the job.',
};
const ANSWERED = { approved: 'Approved', declined: 'Not approved' };
const BUTTONS = { approved: { label: 'Approve', style: 'big' }, declined: { label: 'No', style: 'plain' } };
const ANSWER_TEXTS = { approved: approvedText, declined: declinedText };

const newId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const here = () => `${location.origin}${location.pathname}`;
const urlOf = (side, job) => `${here()}#${side}.${encode(job)}`;
const sendUrlOf = (message) => `${here()}#send.${encodeSend(message)}`;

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

function remember(id, changes) {
  const key = `tally:${id}`;
  const next = { ...recall(id), ...changes };
  memory.set(key, next);
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    console.warn('This browser keeps nothing, so Tally goes by the link.');
  }
}

function keep(side, job) {
  remember(job.job, { side, job });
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

// One page per side: the whole job, and what this side can do next.
function showJob(side, job, elsewhere = false) {
  $('job-title').textContent = TITLES[side];
  $('job-note').textContent = ELSEWHERE[side];
  $('job-note').hidden = !elsewhere;
  $('job-intro').textContent = INTROS[side];
  $('job-total').textContent = money(approvedTotal(job.changes));
  $('job-list').replaceChildren(...job.changes.map((change) => changeRow(side, job, change)));
  $('job-empty').hidden = job.changes.length > 0;
  $('job-invite').hidden = side !== 'home';
  $('job-invite').onclick = () => invite(job);
  $('propose-form').hidden = side !== 'pro';
  readyPropose(job);
  show('job');
}

const backTo = (side, job) => () => showJob(side, job);

// ---- Sending: the person picks the way, and presses send in that app ----

// A message too long for any QR code leaves copying as the way off a computer.
function drawCode(url) {
  try {
    const { viewBox, path } = svgCode(url);
    $('ready-qr-code').setAttribute('viewBox', viewBox);
    $('ready-qr-path').setAttribute('d', path);
    $('ready-qr').hidden = false;
  } catch (err) {
    if (!(err instanceof RangeError)) throw err;  // mutation: equivalent — svgCode throws nothing else, so never rethrowing passes too
    $('ready-qr').hidden = true;
  }
}

function showSend({ to, subject, body }, back) {
  $('ready-body').textContent = body;
  $('ready-sms').href = smsLink(to, body);
  $('ready-mail').href = mailLink(subject, body);
  $('ready-share').hidden = !('share' in navigator);
  $('ready-status').textContent = '';
  $('ready-back').hidden = back === null;
  $('ready-back').onclick = back;
  show('ready');
}

function send(message, back) {
  drawCode(sendUrlOf(message));
  showSend(message, back);
}

// A phone that scanned the code is where the message gets sent, so it needs no code.
function openSend(text) {
  const message = decodeSend(text);
  $('ready-qr').hidden = true;
  showSend(message, null);
}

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

// ---- The homeowner starts, and asks the contractor in ----

const invite = (job) =>
  send({ to: job.pro, subject: SUBJECTS.invite, body: inviteText(urlOf('pro', job)) }, backTo('home', job));

function start() {
  const home = read($('start-phone'), parsePhone);
  invite(keep('home', { job: newId(), home, pro: '', changes: [] }));
}

// ---- The contractor adds a change ----

function readyPropose(job) {
  const pro = job.pro || recall('me').pro || '';
  $('propose-form').reset();
  $('propose-phone').value = pro;
  $('propose-phone-field').hidden = pro !== '';
  $('propose-form').onsubmit = (event) => {
    event.preventDefault();
    failing($('propose-form'), () => propose(job));
  };
}

function propose(job) {
  const what = read($('propose-what'), parseWhat);
  const size = read($('propose-price'), parseMoney);
  const pro = read($('propose-phone'), parsePhone);
  const change = { id: newId(), what, cents: $('propose-off').checked ? -size : size };
  remember('me', { pro });
  const next = keep('pro', addChange({ ...job, pro }, change));
  send({ to: next.home, subject: SUBJECTS.ask, body: askText(change, urlOf('home', next)) }, backTo('pro', next));
}

// ---- The homeowner answers ----

function answer(job, change, state) {
  const next = keep('home', decide(job, change.id, state));
  const body = ANSWER_TEXTS[state](change, approvedTotal(next.changes), urlOf('pro', next));
  send({ to: next.pro, subject: SUBJECTS[state], body }, backTo('home', next));
}

// ---- Which page a link opens ----

// A device stays on the side it first took; a link for the other side shows this side's page.
function openJob(linkSide, text) {
  const theirs = decode(text);
  const { side = linkSide, job: mine } = recall(theirs.job);
  showJob(side, keep(side, mine ? merge(mine, theirs) : theirs), side !== linkSide);
}

function openLink(text) {
  const [, kind, rest] = text.match(LINK) ?? [];
  if (kind === undefined) throw new Error('not a Tally link');
  return kind === 'send' ? openSend(rest) : openJob(kind, rest);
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

// Cancelling the share sheet is the person's answer, not a failure.
async function share() {
  try {
    await navigator.share({ text: $('ready-body').textContent });
  } catch (err) {
    if (err.name !== 'AbortError') $('ready-status').textContent = 'Sharing didn’t work here. Copy the message instead.';
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText($('ready-body').textContent);
    $('ready-status').textContent = 'Copied. Paste it into any message.';
  } catch {
    $('ready-status').textContent = 'Copying is blocked here. Press and hold the message to copy it.';
  }
}

$('start-form').addEventListener('submit', (event) => {
  event.preventDefault();
  failing($('start-form'), start);
});
$('ready-share').addEventListener('click', share);
$('ready-copy').addEventListener('click', copy);
addEventListener('hashchange', open);
open();
