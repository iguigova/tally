import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { svgCode } from '../../src/qr.js';
import { SUBJECTS, encode, encodeSend, mailLink, smsLink } from '../../src/tally.js';

const ROOT = new URL('../../', import.meta.url);
// https, as on the live site: the clipboard and sharing work only on a secure page.
const ORIGIN = 'https://tally.test/';
const HOME_PHONE = '+15550100';
const PRO_PHONE = '+15550123';
const LONG_WHAT = 'Move the sink to the far wall and re-run the drain, supply and dishwasher lines';

// Mutation testing names its active mutant in an environment variable, which
// instrumented code reads from process.env, and a page has no process.
const passMutant = (page) => page.addInitScript((mutant) => {
  globalThis.__stryker__ = { activeMutant: mutant };
}, process.env.__STRYKER_ACTIVE_MUTANT__);

// The page is served from the repository itself, with no server and no port.
// brand.css and brand.js live a folder above the repository, so they 404 here.
async function serve(page) {
  await passMutant(page);
  await page.route(`${ORIGIN}**`, (route) => {
    const path = new URL(route.request().url()).pathname.slice(1) || 'index.html';
    const file = fileURLToPath(new URL(path, ROOT));
    return existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404 });
  });
}

// A share sheet the test can see: it records what was shared, or fails as told.
const fakeShare = (page, failure) => page.addInitScript((name) => {
  globalThis.shared = [];
  Navigator.prototype.share = async (data) => {
    globalThis.shared.push(data);
    if (name) throw new DOMException('stubbed', name);
  };
}, failure);

const noShare = (page) => page.addInitScript(() => {
  delete Navigator.prototype.share;
});

const sendHeading = (page) => page.getByRole('heading', { name: 'Send it' });
const qrCode = (page) => page.getByRole('img', { name: 'QR code that opens this message on a phone' });
const bodyOf = (page) => page.locator('#ready-body').textContent();
const linkIn = (body) => body.split(' ').at(-1);

async function startJob(page, phone = '') {
  await page.goto(ORIGIN);
  await page.locator('#start-phone').fill(phone);
  await page.getByRole('button', { name: 'Send my contractor a link' }).click();
  await expect(sendHeading(page)).toBeVisible();
  return bodyOf(page);
}

// The number field shows only until this device knows the contractor's number.
async function addChange(page, what, price, phone = null) {
  await page.getByLabel('The change').fill(what);
  await page.getByLabel('Price ($)').fill(price);
  if (phone !== null) await page.locator('#propose-phone').fill(phone);
  await page.getByRole('button', { name: 'Send it for approval' }).click();
  await expect(sendHeading(page)).toBeVisible();
  return bodyOf(page);
}

// A link that differs only after the # changes no page, so each visit starts afresh.
async function visit(page, url) {
  await page.goto('about:blank');
  await page.goto(url);
}

async function propose(page, url, what, price, phone = null) {
  await visit(page, url);
  return addChange(page, what, price, phone);
}

// Two people, each on their own device.
async function twoDevices(browser) {
  const home = await browser.newPage();
  const pro = await browser.newPage();
  await serve(home);
  await serve(pro);
  return { home, pro };
}

const backToJob = (page) => page.getByRole('button', { name: 'Back to the job' }).click();
const rowOf = (page, what) => page.locator('#job-list li').filter({ hasText: what });
const approveButton = (page, name) => page.getByRole('button', { name: `Approve: ${name}` });
const noButton = (page, name) => page.getByRole('button', { name: `No: ${name}` });
const totalOf = (page) => page.locator('#job-total');

async function expectWays(page, { to, subject, body }) {
  await expect(page.locator('#ready-body')).toHaveText(body);
  await expect(page.getByRole('link', { name: 'Text message' })).toHaveAttribute('href', smsLink(to, body));
  await expect(page.getByRole('link', { name: 'Email' })).toHaveAttribute('href', mailLink(subject, body));
  await expect(page.getByRole('button', { name: 'Copy' })).toBeVisible();
}

const bigJob = () => ({
  job: '0123456789abcdef',
  home: HOME_PHONE,
  pro: '',
  changes: Array.from({ length: 30 }, (_, i) => ({ id: `${i}`.padStart(16, 'a'), what: LONG_WHAT, cents: 100 * i, state: 'approved' })),
});

test.beforeEach(async ({ page }) => serve(page));

test('sending offers a text, an email and a copy, and opens none by itself', async ({ page }) => {
  const body = await startJob(page);
  await expectWays(page, { to: '', subject: SUBJECTS.invite, body });
  await expect(page).toHaveURL(ORIGIN);
});

test('the code holds a link that opens the same message on a phone', async ({ page, browser }) => {
  const body = await startJob(page);
  const url = `${ORIGIN}#send.${encodeSend({ to: '', subject: SUBJECTS.invite, body })}`;
  const { viewBox, path } = svgCode(url);
  await expect(qrCode(page)).toBeVisible();
  await expect(qrCode(page)).toHaveAttribute('viewBox', viewBox);
  await expect(page.locator('#ready-qr-path')).toHaveAttribute('d', path);

  const phone = await browser.newPage();
  await serve(phone);
  await phone.goto(url);
  await expect(sendHeading(phone)).toBeVisible();
  await expectWays(phone, { to: '', subject: SUBJECTS.invite, body });
  await expect(qrCode(phone)).toBeHidden();
  await expect(phone.getByRole('button', { name: 'Back to the job' })).toBeHidden();
});

test('a cut send link says so', async ({ page }) => {
  await page.goto(`${ORIGIN}#send.${encodeSend({ to: '', subject: SUBJECTS.ask, body: 'hi' }).slice(0, -4)}`);
  await expect(page.getByRole('heading', { name: 'This link is incomplete' })).toBeVisible();
});

test('share hands the message to the phone’s share sheet', async ({ page }) => {
  await fakeShare(page);
  const body = await startJob(page);
  await page.getByRole('button', { name: 'Share…' }).click();
  expect(await page.evaluate(() => globalThis.shared)).toEqual([{ text: body }]);
  await expect(page.getByRole('status')).toHaveText('');
});

test('closing the share sheet is no error, and a failed share says what to do', async ({ page }) => {
  await fakeShare(page, 'AbortError');
  await startJob(page);
  await page.getByRole('button', { name: 'Share…' }).click();
  await expect.poll(() => page.evaluate(() => globalThis.shared.length)).toBe(1);
  await expect(page.getByRole('status')).toHaveText('');

  await fakeShare(page, 'NotAllowedError');
  await startJob(page);
  await page.getByRole('button', { name: 'Share…' }).click();
  await expect(page.getByRole('status')).toHaveText('Sharing didn’t work here. Copy the message instead.');
});

test('share is offered only where the browser can share', async ({ page }) => {
  await noShare(page);
  await startJob(page);
  await expect(page.getByRole('button', { name: 'Share…' })).toBeHidden();
  await expect(page.getByRole('link', { name: 'Text message' })).toBeVisible();
});

test('copy puts the message on the clipboard', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright grants clipboard permission only in Chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const body = await startJob(page);
  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByRole('status')).toHaveText('Copied. Paste it into any message.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(body);
});

test('after sending, the homeowner goes back to their page and can send the link again', async ({ page }) => {
  const url = linkIn(await startJob(page, HOME_PHONE));
  expect(url).toMatch(/#pro\./);
  await backToJob(page);
  await expect(page.getByRole('heading', { name: 'Your job' })).toBeVisible();
  await expect(page.getByText('No changes yet.')).toBeVisible();
  await expect(page.getByLabel('The change')).toBeHidden();
  await page.getByRole('button', { name: 'Send my contractor their link' }).click();
  await expectWays(page, { to: '', subject: SUBJECTS.invite, body: await bodyOf(page) });
  expect(linkIn(await bodyOf(page))).toBe(url);
});

test('the contractor’s link, opened on the homeowner’s device, shows the homeowner’s page', async ({ page }) => {
  await page.goto(linkIn(await startJob(page)));
  await expect(page.getByRole('heading', { name: 'Your job' })).toBeVisible();
  await expect(page.getByText('That link is the one for your contractor. This is your page for the job.')).toBeVisible();
  await expect(page.getByLabel('The change')).toBeHidden();
});

test('changes go back and forth on one page each, and each side sees them all', async ({ browser }) => {
  const { home, pro } = await twoDevices(browser);
  const invite = await startJob(home, HOME_PHONE);

  await propose(pro, linkIn(invite), 'Tile', '450', PRO_PHONE);
  await backToJob(pro);
  await expect(pro.getByRole('heading', { name: 'Changes on this job' })).toBeVisible();
  await expect(rowOf(pro, 'Tile')).toContainText('Waiting for an answer.');
  const ask = await addChange(pro, 'Marble', '900');
  expect(ask).toMatch(/^Change to the job: Marble, \$900\. Tap to approve: .*#home\./);
  await expectWays(pro, { to: HOME_PHONE, subject: SUBJECTS.ask, body: ask });

  await visit(home, linkIn(ask));
  await expect(home.getByRole('heading', { name: 'Your job' })).toBeVisible();
  await expect(rowOf(home, 'Tile')).toContainText('If you approve, changes come to $450 in all.');
  await expect(rowOf(home, 'Marble')).toContainText('If you approve, changes come to $900 in all.');
  await approveButton(home, 'Tile, $450').click();
  const yes = await bodyOf(home);
  expect(yes).toMatch(/^Approved: Tile, \$450\. Changes so far: \$450\. For the next change: .*#pro\./);
  await expectWays(home, { to: PRO_PHONE, subject: SUBJECTS.approved, body: yes });
  await backToJob(home);
  await expect(rowOf(home, 'Tile')).toContainText('Approved');
  await expect(approveButton(home, 'Tile, $450')).toHaveCount(0);
  await noButton(home, 'Marble, $900').click();
  const no = await bodyOf(home);
  expect(no).toMatch(/^Not approved: Marble, \$900\. Changes so far: \$450\. /);
  await expectWays(home, { to: PRO_PHONE, subject: SUBJECTS.declined, body: no });

  await visit(pro, linkIn(no));
  await expect(rowOf(pro, 'Tile')).toContainText('Approved');
  await expect(rowOf(pro, 'Marble')).toContainText('Not approved');
  await expect(totalOf(pro)).toHaveText('$450');
  await addChange(pro, 'Paint', '120');
  await backToJob(pro);
  await expect(pro.locator('#job-list li')).toHaveCount(3);
});

test('an older link adds what it knows and takes back no answer', async ({ browser }) => {
  const { home, pro } = await twoDevices(browser);
  const invite = await startJob(home);
  const first = await propose(pro, linkIn(invite), 'Tile', '450');
  const second = await propose(pro, linkIn(invite), 'Marble', '900');
  await home.goto(linkIn(second));
  await approveButton(home, 'Marble, $900').click();

  await visit(home, linkIn(first));
  await expect(home.locator('#job-list li')).toHaveCount(2);
  await expect(rowOf(home, 'Marble')).toContainText('Approved');
  await expect(totalOf(home)).toHaveText('$900');
});

test('only the homeowner’s page offers Approve', async ({ browser }) => {
  const { home, pro } = await twoDevices(browser);
  const ask = await propose(pro, linkIn(await startJob(home)), 'Tile', '450');
  await visit(pro, linkIn(ask));
  await expect(pro.getByText('That link is the one for the homeowner. This is your page for the job.')).toBeVisible();
  await expect(rowOf(pro, 'Tile')).toContainText('Waiting for an answer.');
  await expect(approveButton(pro, 'Tile, $450')).toHaveCount(0);
});

test('a link from before links named their side says it is incomplete', async ({ page }) => {
  await page.goto(`${ORIGIN}#${encode(bigJob())}`);
  await expect(page.getByRole('heading', { name: 'This link is incomplete' })).toBeVisible();
});

test('a message too long for a code is still there to send', async ({ page }) => {
  const body = await propose(page, `${ORIGIN}#pro.${encode(bigJob())}`, 'Tile', '450');
  const url = `${ORIGIN}#send.${encodeSend({ to: HOME_PHONE, subject: SUBJECTS.ask, body })}`;
  expect(new TextEncoder().encode(url).length).toBeGreaterThan(2953);
  await expect(qrCode(page)).toBeHidden();
  await expectWays(page, { to: HOME_PHONE, subject: SUBJECTS.ask, body });
});
