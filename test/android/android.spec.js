import { test, expect, _android as android } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { SUBJECTS, encodeSend } from '../../src/tally.js';
import { serve } from './serve.js';

// Real Chrome on an Android emulator, handing each message to the app that sends it.
const PORT = 8123;
const ORIGIN = `http://localhost:${PORT}/`;
const CHROME = 'com.android.chrome';
const MESSAGES = 'com.google.android.apps.messaging';
const GMAIL = 'com.google.android.gm';
const SHARE_SHEET = 'com.android.intentresolver';
const APPS = [CHROME, MESSAGES, GMAIL];

const adb = (...args) => execFileSync(join(process.env.ANDROID_HOME, 'platform-tools/adb'), args, { encoding: 'utf8' });

let server;
let device;
let context;
let page;

test.beforeAll(async () => {
  server = await serve(PORT);
  adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`);
  [device] = await android.devices();
});

test.afterAll(async () => {
  await device?.close();
  server?.close();
});

test.beforeEach(async () => {
  for (const app of APPS) await device.shell(`am force-stop ${app}`);
  context = await device.launchBrowser();
  page = await context.newPage();
});

test.afterEach(async () => context?.close());

async function startJob() {
  await page.goto(ORIGIN);
  await page.getByRole('button', { name: 'Send my contractor a link' }).click();
  await expect(page.getByRole('heading', { name: 'Send it' })).toBeVisible();
  return page.locator('#ready-body').textContent();
}

const opens = (pkg, more = {}) => device.wait({ pkg, ...more }, { timeout: 20_000 });

test('Text message opens Messages addressed, with the message written', async () => {
  const message = { to: '+15550123', subject: SUBJECTS.ask, body: 'Change to the job: Tile, $450.' };
  await page.goto(`${ORIGIN}#send.${encodeSend(message)}`);
  await page.getByRole('link', { name: 'Text message' }).click({ noWaitAfter: true });
  await opens(MESSAGES, { text: 'Texting with 555-0123 (SMS/MMS)' });
  await opens(MESSAGES, { text: message.body });
});

test('with no number yet, Messages asks who to send to and keeps the message', async () => {
  const body = await startJob();
  await page.getByRole('link', { name: 'Text message' }).click({ noWaitAfter: true });
  await opens(MESSAGES, { text: 'To:' });
  await device.shell('input text 5550199 && input keyevent KEYCODE_ENTER');
  await opens(MESSAGES, { text: body });
});

// No account is signed in on the emulator, so Gmail opens at its welcome screen.
test('Email opens the mail app', async () => {
  await startJob();
  await page.getByRole('link', { name: 'Email' }).click({ noWaitAfter: true });
  await opens(GMAIL);
});

test('Share opens Android’s share sheet with the message', async () => {
  const body = await startJob();
  await page.getByRole('button', { name: 'Share…' }).click();
  await opens(SHARE_SHEET, { text: 'Sharing text' });
  await opens(SHARE_SHEET, { text: body });
});

test('the code’s link, opened as a camera opens it, shows the message ready to send', async () => {
  const body = await startJob();
  const url = `${ORIGIN}#send.${encodeSend({ to: '', subject: SUBJECTS.invite, body })}`;
  const opened = context.waitForEvent('page');
  await device.shell(`am start -a android.intent.action.VIEW -d '${url}' ${CHROME}`);
  const phone = await opened;
  await expect(phone.getByRole('heading', { name: 'Send it' })).toBeVisible();
  await expect(phone.locator('#ready-body')).toHaveText(body);
  await expect(phone.getByRole('link', { name: 'Text message' })).toBeVisible();
});
