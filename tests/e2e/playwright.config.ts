import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  timeout: 30_000,
  workers: 2,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'https://tradegrid-staging.pages.dev',
    ignoreHTTPSErrors: true, // the local copy uses a throwaway certificate
    // The real staging names point at the local copy, and everything else is blocked, so a test can never touch the live site.
    launchOptions: { args: ['--host-resolver-rules=MAP tradegrid-staging.pages.dev:443 127.0.0.1:8822, MAP *.tradegrid-staging.pages.dev:443 127.0.0.1:8822'] },
    proxy: { server: 'http://127.0.0.1:1', bypass: '*.pages.dev,127.0.0.1' },
  },
  webServer: { command: 'node stack.mjs', url: 'http://127.0.0.1:9100/ready', timeout: 90_000, reuseExistingServer: false, gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 } },
});
