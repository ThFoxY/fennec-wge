import { defineConfig, devices } from "@playwright/test";
import { DEMO_HOST, DEMO_PORT } from "./vite.config.ts";

const ci = process.env["CI"] !== undefined;

// End-to-end test of the render demo, in Chromium. WebGPU is checked where the browser
// offers it; WebGL2 always. The "chromium" channel runs the full browser in its new
// headless mode: the separate headless shell loses its WebGPU device as soon as PixiJS
// has probed for WebGPU support.
export default defineConfig({
  testDir: "e2e",
  forbidOnly: ci,
  // Two GPU views start per test, slowly on a busy machine.
  timeout: 60_000,
  reporter: ci ? "github" : "list",
  use: {
    baseURL: `http://${DEMO_HOST}:${DEMO_PORT}`,
    // What CI uploads when a test fails: a trace to replay, and the page as it was.
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        channel: "chromium",
        launchOptions: { args: ["--enable-unsafe-webgpu"] },
      },
    },
  ],
  webServer: {
    // The production build, as players get it; the dev server, which serves hundreds of
    // separate modules to each view, is too slow to load reliably. Through Node, not the
    // vite shim, which pnpm does not create on Windows.
    command:
      "node node_modules/vite/bin/vite.js build && node node_modules/vite/bin/vite.js preview",
    url: `http://${DEMO_HOST}:${DEMO_PORT}`,
    reuseExistingServer: !ci,
  },
});
