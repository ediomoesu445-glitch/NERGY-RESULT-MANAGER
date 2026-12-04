import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";

// End-to-end test of the demo story (e2e/). Runs against the dev server on port 3100,
// starting it if needed. The local database serves one connection at a time, so the
// test runs serially and allows slow first page loads.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 20 * 60_000,
  expect: { timeout: 60_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3100",
    actionTimeout: 60_000,
    navigationTimeout: 120_000,
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "npx next dev --port 3100", url: "http://localhost:3100/login", reuseExistingServer: true, timeout: 300_000 },
});
