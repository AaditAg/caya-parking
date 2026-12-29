import { defineConfig } from "@playwright/test";

const PORT = 3123;
/** Runs against a production build with its own throwaway database. Run `npm run build` first. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 3,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Uses the Chrome already on this computer. Set PW_CHANNEL=chromium after `npx playwright install chromium`.
    channel: process.env.PW_CHANNEL ?? "chrome",
    // Deliberately not Dubai: the app must not depend on the device's timezone.
    timezoneId: "America/New_York",
    viewport: { width: 375, height: 740 },
    hasTouch: true,
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  } as object,
  webServer: {
    command: "rm -rf data/e2e && npx tsx tests/e2e/setup.ts && npx next start -p 3123",
    port: PORT,
    reuseExistingServer: false,
    env: { DATABASE_URL: process.env.E2E_DATABASE_URL ?? "pglite:./data/e2e/pg", SMTP_HOST: "" },
  },
});
