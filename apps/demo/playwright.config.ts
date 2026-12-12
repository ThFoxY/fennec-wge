import { defineConfig, devices } from "@playwright/test";
import { DEMO_HOST, DEMO_PORT } from "./server-address.ts";

const ci = process.env["CI"] !== undefined;

// End-to-end test of the render demo, in Chromium. WebGPU is checked where the browser
// offers it; WebGL2 always. The "chromium" channel runs the full browser in its new
// headless mode: the separate headless shell loses its WebGPU device as soon as PixiJS
// has probed for WebGPU support.
/** Vite, run by Node with the workspace's source condition. */
const VITE = "node --conditions=@fennec-wge/source node_modules/vite/bin/vite.js";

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
    // vite shim, which pnpm does not create on Windows. The config loads the event sheet
    // compiler from its sources, as the rest of the workspace does (docs/adr/0032).
    command: [`${VITE} build --configLoader native`, `${VITE} preview --configLoader native`].join(
      " && ",
    ),
    url: `http://${DEMO_HOST}:${DEMO_PORT}`,
    reuseExistingServer: !ci,
  },
});
