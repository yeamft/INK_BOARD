import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  fullyParallel: true,
  workers: 6,
  use: { channel: 'chrome', actionTimeout: 5000, baseURL: 'http://localhost:4173', screenshot: 'only-on-failure' },
  webServer: {
    command: 'npm run build && exec npx tsx server/e2e.ts', url: 'http://localhost:4173/api/health', reuseExistingServer: false, timeout: 120_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } }, testIgnore: /touch/ },
    { name: 'touch', use: { ...devices['Pixel 7'] }, testMatch: /touch/ },
  ],
});
