import { fileURLToPath } from "node:url";
import { defaultClientConditions, defineConfig } from "vite";

/** Address of the demo's server; the end-to-end test uses it too. */
export const DEMO_HOST = "127.0.0.1";
export const DEMO_PORT = 5199;

const page = (name: string): string => fileURLToPath(new URL(name, import.meta.url));

// Workspace packages are served from their TypeScript sources (docs/adr/0032). The demo
// has two pages: the one people open, and the view it shows twice in frames.
export default defineConfig({
  resolve: { conditions: ["@fennec-wge/source", ...defaultClientConditions] },
  server: { host: DEMO_HOST, port: DEMO_PORT, strictPort: true },
  preview: { host: DEMO_HOST, port: DEMO_PORT, strictPort: true },
  build: {
    target: "es2023",
    rolldownOptions: { input: { index: page("index.html"), view: page("view.html") } },
  },
});
