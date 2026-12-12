import { fileURLToPath } from "node:url";
import { defaultClientConditions, defineConfig } from "vite";
import { eventSheets } from "./event-sheets-plugin.ts";
import { DEMO_HOST, DEMO_PORT } from "./server-address.ts";

const page = (name: string): string => fileURLToPath(new URL(name, import.meta.url));

// Workspace packages are served from their TypeScript sources (docs/adr/0032). The demo
// has two pages: the one people open, and the view it shows twice in frames. Event sheets
// import as compiled modules.
export default defineConfig({
  plugins: [eventSheets()],
  resolve: { conditions: ["@fennec-wge/source", ...defaultClientConditions] },
  server: { host: DEMO_HOST, port: DEMO_PORT, strictPort: true },
  preview: { host: DEMO_HOST, port: DEMO_PORT, strictPort: true },
  build: {
    target: "es2023",
    rolldownOptions: { input: { index: page("index.html"), view: page("view.html") } },
  },
});
