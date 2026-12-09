import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { svgCode } from '../../src/qr.js';
import { encode, smsCode } from '../../src/tally.js';

const ROOT = new URL('../../', import.meta.url);
const ORIGIN = 'http://tally.test/';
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

// Sending sets location to an sms: link, which a test browser cannot open.
const send = (button) => button.click({ noWaitAfter: true });

const bigJob = () => ({
  job: '0123456789abcdef',
  home: '+15550100',
  pro: '',
  approved: Array.from({ length: 30 }, (_, i) => ({ id: `${i}`.padStart(16, 'a'), what: LONG_WHAT, cents: 100 * i })),
  ask: null,
});

test.beforeEach(async ({ page }) => serve(page));

test('a computer gets a code that opens the same text on a phone', async ({ page }) => {
  await page.goto(ORIGIN);
  await send(page.getByRole('button', { name: 'Text my contractor' }));
  await expect(page.getByRole('heading', { name: 'Now press send' })).toBeVisible();
  const body = await page.locator('#ready-body').textContent();
  const { viewBox, path } = svgCode(smsCode('', body));
  const code = page.getByRole('img', { name: 'QR code that opens this text on a phone' });
  await expect(code).toBeVisible();
  await expect(code).toHaveAttribute('viewBox', viewBox);
  await expect(page.locator('#ready-qr-path')).toHaveAttribute('d', path);
});

test('a text too long for a code is still there to copy', async ({ page }) => {
  await page.goto(`${ORIGIN}#${encode(bigJob())}`);
  await page.getByLabel('The change').fill('Tile');
  await page.getByLabel('Price ($)').fill('450');
  await send(page.getByRole('button', { name: 'Text it for approval' }));
  await expect(page.getByRole('heading', { name: 'Now press send' })).toBeVisible();
  const body = await page.locator('#ready-body').textContent();
  expect(new TextEncoder().encode(smsCode('+15550100', body)).length).toBeGreaterThan(2953);
  await expect(page.getByRole('img', { name: 'QR code that opens this text on a phone' })).toBeHidden();
});
