import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against the app with the built-in mock AI (AI_PROVIDER=mock):
 * no key, no network, deterministic answers.
 *
 * PORT selects the port (default 3000). E2E_PROD=1 tests the production build (`npm run build` first);
 * otherwise the dev server is used.
 */
const port = Number(process.env.PORT || 3000);
// Sandboxes that ship their own Chromium expose it here; elsewhere Playwright uses its downloaded browser.
const systemChromium = process.env.PLAYWRIGHT_CHROMIUM || (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);
const production = Boolean(process.env.E2E_PROD || process.env.CI);

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: production ? 30_000 : 90_000,
  expect: { timeout: production ? 7_000 : 20_000 },
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  outputDir: "test-results",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: "off",
    screenshot: "only-on-failure",
    actionTimeout: production ? 10_000 : 30_000,
    launchOptions: systemChromium ? { executablePath: systemChromium } : undefined,
  },
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: production ? `npx next start --hostname 127.0.0.1 --port ${port}` : `npx next dev --hostname 127.0.0.1 --port ${port}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      AI_PROVIDER: "mock",
      ATELIER_BACKUP_DIR: process.env.ATELIER_BACKUP_DIR || "./test-results/backups",
    },
  },
});
