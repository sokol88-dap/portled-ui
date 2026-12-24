import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: true,
  // A test that fails now and then has a cause.
  retries: 0,
  forbidOnly: true,
  reporter: "list",
  // Without a zone of its own a browser has the machine's, and east of Greenwich the frame has a hint in the morning.
  use: { trace: "retain-on-failure", timezoneId: "UTC" },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
});
