import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { encode } from '../../src/tally.js';

const ROOT = new URL('../../', import.meta.url);
// https, as on the live site: the clipboard works only on a secure page.
const ORIGIN = 'https://tally.test/';
const UPDATED_PRO = 'Updated. Copy the link again and send it to the homeowner.';
const UPDATED_HOME = 'Updated. Copy the link again and send it to your contractor.';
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

const linkOf = (page) => page.locator('#link-text').textContent();
const statusOf = (page) => page.locator('#link-status');
const rowOf = (page, what) => page.locator('#job-list li').filter({ hasText: what });
const approveButton = (page, name) => page.getByRole('button', { name: `Approve: ${name}` });
const noButton = (page, name) => page.getByRole('button', { name: `No: ${name}` });
const totalOf = (page) => page.locator('#job-total');

async function startJob(page) {
  await page.goto(ORIGIN);
  await page.getByRole('button', { name: 'Start a job' }).click();
  await expect(page.getByRole('heading', { name: 'Your job' })).toBeVisible();
  return linkOf(page);
}

// A link that differs only after the # changes no page, so each visit starts afresh.
async function visit(page, url) {
  await page.goto('about:blank');
  await page.goto(url);
}

async function addChange(page, what, price) {
  await page.getByLabel('The change').fill(what);
  await page.getByLabel('Price ($)').fill(price);
  await page.getByRole('button', { name: 'Add this change' }).click();
  await expect(statusOf(page)).toHaveText(UPDATED_PRO);
  return linkOf(page);
}

async function propose(page, url, what, price) {
  await visit(page, url);
  return addChange(page, what, price);
}

// Two people, each on their own device.
async function twoDevices(browser) {
  const home = await browser.newPage();
  const pro = await browser.newPage();
  await serve(home);
  await serve(pro);
  return { home, pro };
}

const bigJob = () => ({
  job: '0123456789abcdef',
  changes: Array.from({ length: 30 }, (_, i) => ({ id: `${i}`.padStart(16, 'a'), what: LONG_WHAT, cents: 100 * i, state: 'approved' })),
});

test.beforeEach(async ({ page }) => serve(page));

test('starting a job shows the contractor’s link, and the page keeps its own', async ({ page }) => {
  const link = await startJob(page);
  expect(link).toMatch(/^https:\/\/tally\.test\/#pro\.[\w-]+$/);
  await expect(page.getByRole('heading', { name: 'Your contractor’s link' })).toBeVisible();
  await expect(page.getByText('Copy it and send it to your contractor, by text or email.')).toBeVisible();
  await expect(statusOf(page)).toHaveText('');
  await expect(page.locator('#job-note')).toBeHidden();
  await expect(page.getByText('No changes yet.')).toBeVisible();
  await expect(page.getByLabel('The change')).toBeHidden();
  await expect(page).toHaveURL(/#home\./);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your job' })).toBeVisible();
  expect(await linkOf(page)).toBe(link);
});

test('copy puts the link on the clipboard', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright grants clipboard permission only in Chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const link = await startJob(page);
  await page.getByRole('button', { name: 'Copy the link' }).click();
  await expect(statusOf(page)).toHaveText('Copied. Paste it into a text or email to your contractor.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
});

test('where copying is blocked, the page says how to copy by hand', async ({ page }) => {
  await page.addInitScript(() => {
    Clipboard.prototype.writeText = async () => {
      throw new DOMException('stubbed', 'NotAllowedError');
    };
  });
  await startJob(page);
  await page.getByRole('button', { name: 'Copy the link' }).click();
  await expect(statusOf(page)).toHaveText('Copying is blocked here. Press and hold the link to copy it.');
});

test('the contractor’s link, opened on the homeowner’s device, shows the homeowner’s page', async ({ page }) => {
  await visit(page, await startJob(page));
  await expect(page.getByRole('heading', { name: 'Your job' })).toBeVisible();
  await expect(page.getByText('That link is the one for your contractor. This is your page for the job.')).toBeVisible();
  await expect(page.getByLabel('The change')).toBeHidden();
});

test('changes go back and forth by links, and each side sees them all', async ({ browser }) => {
  const { home, pro } = await twoDevices(browser);
  const invite = await startJob(home);

  await visit(pro, invite);
  await expect(pro.getByRole('heading', { name: 'Changes on this job' })).toBeVisible();
  await expect(pro.getByRole('heading', { name: 'The homeowner’s link' })).toBeVisible();
  await expect(statusOf(pro)).toHaveText('');
  await addChange(pro, 'Tile', '450');
  await expect(pro.getByLabel('The change')).toHaveValue('');
  await expect(rowOf(pro, 'Tile')).toContainText('Waiting for an answer.');
  const ask = await addChange(pro, 'Marble', '900');
  expect(ask).toMatch(/#home\./);
  await expect(pro).toHaveURL(/#pro\./);

  await visit(home, ask);
  await expect(home.getByRole('heading', { name: 'Your job' })).toBeVisible();
  await expect(home.locator('#job-note')).toBeHidden();
  await expect(rowOf(home, 'Tile')).toContainText('If you approve, changes come to $450 in all.');
  await expect(rowOf(home, 'Marble')).toContainText('If you approve, changes come to $900 in all.');
  await approveButton(home, 'Tile, $450').click();
  await expect(statusOf(home)).toHaveText(UPDATED_HOME);
  await expect(rowOf(home, 'Tile')).toContainText('Approved');
  await expect(approveButton(home, 'Tile, $450')).toHaveCount(0);
  await expect(totalOf(home)).toHaveText('$450');
  await noButton(home, 'Marble, $900').click();
  await expect(rowOf(home, 'Marble')).toContainText('Not approved');
  const reply = await linkOf(home);
  expect(reply).toMatch(/#pro\./);

  await visit(pro, reply);
  await expect(rowOf(pro, 'Tile')).toContainText('Approved');
  await expect(rowOf(pro, 'Marble')).toContainText('Not approved');
  await expect(totalOf(pro)).toHaveText('$450');
  await addChange(pro, 'Paint', '120');
  await expect(pro.locator('#job-list li')).toHaveCount(3);
});

test('a change can take money off', async ({ browser }) => {
  const { home, pro } = await twoDevices(browser);
  await visit(pro, await startJob(home));
  await pro.getByLabel('This takes money off').check();
  const ask = await addChange(pro, 'Cheaper tile', '120');
  await visit(home, ask);
  await approveButton(home, 'Cheaper tile, −$120').click();
  await expect(totalOf(home)).toHaveText('−$120');
});

test('a change needs words and a price', async ({ browser }) => {
  const { home, pro: page } = await twoDevices(browser);
  await visit(page, await startJob(home));
  await page.getByLabel('The change').fill('Tile');
  await page.getByLabel('Price ($)').fill('lots');
  await page.getByRole('button', { name: 'Add this change' }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter a price, like 450 or 450.50.');
  await expect(page.getByLabel('Price ($)')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('No changes yet.')).toBeVisible();
  await addChange(page, 'Tile', '450');
  await expect(page.getByLabel('Price ($)')).not.toHaveAttribute('aria-invalid');
  await expect(page.getByRole('alert')).toHaveText('');
});

test('an older link adds what it knows and takes back no answer', async ({ browser }) => {
  const { home, pro } = await twoDevices(browser);
  const invite = await startJob(home);
  const first = await propose(pro, invite, 'Tile', '450');
  const second = await propose(pro, invite, 'Marble', '900');
  await visit(home, second);
  await approveButton(home, 'Marble, $900').click();

  await visit(home, first);
  await expect(home.locator('#job-list li')).toHaveCount(2);
  await expect(rowOf(home, 'Marble')).toContainText('Approved');
  await expect(totalOf(home)).toHaveText('$900');
});

test('only the homeowner’s page offers Approve', async ({ browser }) => {
  const { home, pro } = await twoDevices(browser);
  const ask = await propose(pro, await startJob(home), 'Tile', '450');
  await visit(pro, ask);
  await expect(pro.getByText('That link is the one for the homeowner. This is your page for the job.')).toBeVisible();
  await expect(rowOf(pro, 'Tile')).toContainText('Waiting for an answer.');
  await expect(approveButton(pro, 'Tile, $450')).toHaveCount(0);
});

test('a link that names no side, or is cut, says it is incomplete', async ({ page }) => {
  for (const hash of [encode(bigJob()), `pro.${encode(bigJob()).slice(0, -9)}`]) {
    await visit(page, `${ORIGIN}#${hash}`);
    await expect(page.getByRole('heading', { name: 'This link is incomplete' })).toBeVisible();
  }
});

test('a long job still makes a working link', async ({ page }) => {
  await visit(page, `${ORIGIN}#pro.${encode(bigJob())}`);
  await expect(page.locator('#job-list li')).toHaveCount(30);
  await addChange(page, 'Tile', '450');
  await expect(page.locator('#job-list li')).toHaveCount(31);
});
