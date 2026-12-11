import { defineConfig, devices } from '@playwright/test';

// Under mutation testing one failure is the whole answer, and waiting out the
// rest would run past the time a mutant is allowed.
const mutating = process.env.__STRYKER_ACTIVE_MUTANT__ !== undefined;

export default defineConfig({
  testDir: '.',
  forbidOnly: true,
  maxFailures: mutating ? 1 : 0,
  projects: [
    { name: 'android-chrome', use: devices['Pixel 7'] },
    { name: 'iphone-safari', use: devices['iPhone 17'] },
  ],
});
