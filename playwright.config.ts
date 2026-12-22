import { defineConfig } from '@playwright/test';

// Visual regression for every camera view. Baselines live in e2e/__screenshots__ and are platform-neutral
// (software GL in headless Chromium); regenerate with `npm run e2e:update` after an intentional visual change.
export default defineConfig({
  testDir: './e2e',
  timeout: 240_000,
  workers: 1,
  reporter: [['list']],
  snapshotPathTemplate: '{testDir}/__screenshots__/{arg}{ext}',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.1, animations: 'disabled' } },
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1200, height: 630 },
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: {
    command: 'npm run dev -- --port 4173 --strictPort --bypass-lock',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
