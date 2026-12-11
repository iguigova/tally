import {
  SUBJECTS, approve, approvedText, askText, declinedText, decline, decode, decodeSend, encode, encodeSend,
  inviteText, mailLink, money, parseMoney, parsePhone, parseWhat, smsLink, total,
} from './tally.js';
import { svgCode } from './qr.js';

const $ = (id) => document.getElementById(id);
const SCREENS = ['start', 'propose', 'answer', 'answered', 'home', 'ready', 'broken'];
const SEND = 'send.';

const newId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const here = () => `${location.origin}${location.pathname}`;
const urlOf = (job) => `${here()}#${encode(job)}`;
const sendUrlOf = (message) => `${here()}#${SEND}${encodeSend(message)}`;

// ---- What this phone remembers: the link alone is enough when it can't ----

const memory = new Map();
const NOTHING = { owner: false, job: null, answers: {}, sent: [] };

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

// The homeowner's own list outranks one that arrives in a link.
function trusted(job) {
  const { owner, job: mine } = recall(job.job);
  return owner && mine ? { ...job, approved: mine.approved, home: mine.home } : job;
}

// ---- Screens ----

function show(name) {
  for (const screen of SCREENS) $(screen).hidden = screen !== name;
  $(`${name}-title`).focus();
  scrollTo(0, 0);
}

function listChanges(list, changes) {
  const rows = changes.map(({ what, cents }) => {
    const row = document.createElement('li');
    const label = document.createElement('span');
    const price = document.createElement('span');
    label.textContent = what;
    price.textContent = money(cents);
    row.append(label, price);
    return row;
  });
  list.replaceChildren(...rows);
}

function showSoFar(prefix, job) {
  $(`${prefix}-sofar`).hidden = job.approved.length === 0;
  $(`${prefix}-total`).textContent = money(total(job.approved));
  listChanges($(`${prefix}-list`), job.approved);
}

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

function showSend({ to, subject, body }) {
  $('ready-body').textContent = body;
  $('ready-sms').href = smsLink(to, body);
  $('ready-mail').href = mailLink(subject, body);
  $('ready-share').hidden = !('share' in navigator);
  $('ready-status').textContent = '';
  show('ready');
}

function send(message) {
  drawCode(sendUrlOf(message));
  showSend(message);
}

// A phone that scanned the code is where the message gets sent, so it needs no code.
function openSend(text) {
  const message = decodeSend(text);
  $('ready-qr').hidden = true;
  showSend(message);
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

// ---- The homeowner starts ----

function start() {
  const home = read($('start-phone'), parsePhone);
  const job = { job: newId(), home, pro: '', approved: [], ask: null };
  remember(job.job, { owner: true, job });
  send({ to: '', subject: SUBJECTS.invite, body: inviteText(urlOf(job)) });
}

// ---- The contractor proposes ----

function showPropose(job) {
  const pro = job.pro || recall('me').pro || '';
  showSoFar('propose', job);
  $('propose-form').reset();
  $('propose-phone').value = pro;
  $('propose-phone-field').hidden = pro !== '';
  $('propose-form').onsubmit = (event) => {
    event.preventDefault();
    failing($('propose-form'), () => propose(job));
  };
  show('propose');
}

function propose(job) {
  const what = read($('propose-what'), parseWhat);
  const size = read($('propose-price'), parseMoney);
  const pro = read($('propose-phone'), parsePhone);
  const cents = $('propose-off').checked ? -size : size;
  const ask = { id: newId(), what, cents };
  remember('me', { pro });
  remember(job.job, { sent: [...recall(job.job).sent, ask.id] });
  send({ to: job.home, subject: SUBJECTS.ask, body: askText(ask, urlOf({ ...job, pro, ask })) });
}

// ---- The homeowner answers ----

function showAnswer(job) {
  $('answer-what').textContent = job.ask.what;
  $('answer-price').textContent = money(job.ask.cents);
  $('answer-after').textContent = money(total(approve(job).approved));
  $('answer-yes').onclick = () => answer(job, true);
  $('answer-no').onclick = () => answer(job, false);
  show('answer');
}

function answer(job, yes) {
  const next = yes ? approve(job) : decline(job);
  const answers = { ...recall(job.job).answers, [job.ask.id]: yes };
  remember(job.job, { owner: true, job: next, answers });
  sendAnswer(next, job.ask, yes);
}

function sendAnswer(job, ask, yes) {
  const write = yes ? approvedText : declinedText;
  const body = write(ask, total(job.approved), urlOf({ ...job, ask: null }));
  send({ to: job.pro, subject: yes ? SUBJECTS.approved : SUBJECTS.declined, body });
}

function showAnswered(job, yes) {
  $('answered-title').textContent = yes ? 'You approved this' : 'You said no to this';
  $('answered-what').textContent = `${job.ask.what}, ${money(job.ask.cents)}`;
  $('answered-again').hidden = false;
  $('answered-again').onclick = () => sendAnswer(job, job.ask, yes);
  show('answered');
}

function showWaiting(job) {
  $('answered-title').textContent = 'Waiting for an answer';
  $('answered-what').textContent = `${job.ask.what}, ${money(job.ask.cents)}`;
  $('answered-again').hidden = true;
  show('answered');
}

function showHome(job) {
  showSoFar('home', job);
  $('home-again').onclick = () => send({ to: job.pro, subject: SUBJECTS.invite, body: inviteText(urlOf(job)) });
  show('home');
}

// ---- Which screen a link opens ----

function openAsk(job, { answers, sent }) {
  const answered = answers[job.ask.id];
  if (answered !== undefined) return showAnswered(job, answered);
  if (sent.includes(job.ask.id)) return showWaiting(job);
  return showAnswer(job);
}

function openJob(text) {
  const job = trusted(decode(text));
  const mine = recall(job.job);
  if (job.ask) return openAsk(job, mine);
  return mine.owner ? showHome(job) : showPropose(job);
}

const openLink = (text) => (text.startsWith(SEND) ? openSend(text.slice(SEND.length)) : openJob(text));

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
