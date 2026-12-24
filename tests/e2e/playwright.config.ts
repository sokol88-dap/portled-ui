import { defineConfig, devices } from "@playwright/test";

import { UI_URL } from "./stack.ts";

// The layer against the real system, apart from the browser layer, which `npm run test:browser` runs. scripts/e2e
// starts the system and runs this.
export default defineConfig({
  testDir: ".",
  fullyParallel: true,
  retries: 0,
  forbidOnly: true,
  reporter: "list",
  // Keycloak has a device code asked for every five seconds, and a service that has just started answers slowly.
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: UI_URL,
    trace: "retain-on-failure",
    timezoneId: "UTC",
    // Keycloak's pages are in the browser's language.
    locale: "en-US",
  },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
});
