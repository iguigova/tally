import { defineConfig } from '@playwright/test';

// One emulator, so one test at a time.
export default defineConfig({
  testDir: '.',
  forbidOnly: true,
  workers: 1,
  timeout: 120_000,
  globalSetup: './emulator.js',
});
