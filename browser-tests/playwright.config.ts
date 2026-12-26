import { defineConfig } from '@playwright/test';
import { ORIGIN } from './site';

export default defineConfig({
  testMatch: 'videos.ts',
  globalSetup: './site.ts',
  outputDir: '../videos/raw',
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [['list'], ['./results.ts']],
  use: {
    channel: 'chrome',
    baseURL: ORIGIN,
    viewport: { width: 1280, height: 720 },
    actionTimeout: 5_000,
    serviceWorkers: 'block',
    // The last guard: Chrome can't look up any address, not even one on this computer.
    launchOptions: { args: ['--host-resolver-rules=MAP * ~NOTFOUND'] },
  },
});
