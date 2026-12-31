import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  // One browser at a time with room to spare, so slow computers pass too.
  timeout: 90_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'https://tradegrid-staging.pages.dev',
    ignoreHTTPSErrors: true, // the local copy uses a throwaway certificate
    // The real staging names point at the local copy, and everything else is blocked, so a test can never touch the live site.
    launchOptions: { args: ['--host-resolver-rules=MAP tradegrid-staging.pages.dev:443 127.0.0.1:8822, MAP *.tradegrid-staging.pages.dev:443 127.0.0.1:8822',
      // A drawn test picture and tone instead of this computer's camera and microphone. Permission still has to be given.
      '--use-fake-device-for-media-stream=device-count=2'] },
    proxy: { server: 'http://127.0.0.1:1', bypass: '*.pages.dev,127.0.0.1' },
  },
  webServer: { command: 'node stack.mjs', url: 'http://127.0.0.1:9100/ready', timeout: 180_000, reuseExistingServer: false, gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 } },
});
