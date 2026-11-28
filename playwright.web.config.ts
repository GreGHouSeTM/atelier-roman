import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

/**
 * Tests of the web version (static site in out/, no server code).
 * Build it with the mock AI first:  NEXT_PUBLIC_AI_PROVIDER=mock npm run build:web
 * then:  npx playwright test -c playwright.web.config.ts
 */
const port = Number(process.env.WEB_PORT || 3200);
const systemChromium = process.env.PLAYWRIGHT_CHROMIUM || (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);

export default defineConfig({
  testDir: "./tests/web",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  outputDir: "test-results/web",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: "off",
    screenshot: "only-on-failure",
    launchOptions: systemChromium ? { executablePath: systemChromium } : undefined,
  },
  projects: [{ name: "web-chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `node tests/tools/serve-web.mjs ${port}`,
    url: `http://127.0.0.1:${port}/atelier-roman/`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
