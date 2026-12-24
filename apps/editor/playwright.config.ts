import { defineConfig, devices } from "@playwright/test";
import { EDITOR_HOST, EDITOR_PORT } from "./server-address.ts";

const ci = process.env["CI"] !== undefined;

/** Vite, run by Node with the workspace's source condition: see apps/demo. */
const VITE = "node --conditions=@fennec-wge/source node_modules/vite/bin/vite.js";

// The editor in the three browser engines Fennec supports (docs/adr/0025).
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: ci,
  reporter: ci ? "github" : "list",
  use: {
    baseURL: `http://${EDITOR_HOST}:${EDITOR_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] },
  ],
  webServer: {
    command: [`${VITE} build --configLoader native`, `${VITE} preview --configLoader native`].join(
      " && ",
    ),
    url: `http://${EDITOR_HOST}:${EDITOR_PORT}`,
    reuseExistingServer: !ci,
  },
});
