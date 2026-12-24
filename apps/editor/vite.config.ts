import solid from "@solidjs/vite-plugin";
import { defaultClientConditions, defineConfig } from "vite";
import { EDITOR_HOST, EDITOR_PORT } from "./server-address.ts";

// Workspace packages are served from their TypeScript sources (docs/adr/0032).
export default defineConfig({
  plugins: [solid()],
  resolve: { conditions: ["@fennec-wge/source", ...defaultClientConditions] },
  server: { host: EDITOR_HOST, port: EDITOR_PORT, strictPort: true },
  preview: { host: EDITOR_HOST, port: EDITOR_PORT, strictPort: true },
  build: { target: "es2023" },
});
