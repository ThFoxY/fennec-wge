import solid from "@solidjs/vite-plugin";
import { defaultClientConditions, defineConfig, type Plugin } from "vite";
import { playPage } from "./play-page-plugin.ts";
import { EDITOR_HOST, EDITOR_PORT } from "./server-address.ts";

/**
 * The only page in a frame is the one of a game (docs/adr/0076): it must not go to another site,
 * which would then get the project.
 */
const FRAMES = "frame-src 'self'";

/**
 * What the built page may load, in the browser and in the desktop app (docs/adr/0068): its
 * own files, and images from memory, which the renderer fetches. `ipc:` is how the page calls
 * the desktop app.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "img-src 'self' blob:",
  "connect-src 'self' blob: ipc: http://ipc.localhost",
  FRAMES,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** Writes the policy into the built page: Vite's dev server needs inline scripts. */
const contentSecurityPolicy: Plugin = {
  name: "fennec:content-security-policy",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: CONTENT_SECURITY_POLICY },
      injectTo: "head-prepend",
    },
  ],
};

// Workspace packages are served from their TypeScript sources (docs/adr/0032).
export default defineConfig({
  plugins: [solid(), contentSecurityPolicy, playPage()],
  resolve: { conditions: ["@fennec-wge/source", ...defaultClientConditions] },
  server: {
    host: EDITOR_HOST,
    port: EDITOR_PORT,
    strictPort: true,
    headers: { "Content-Security-Policy": FRAMES },
  },
  preview: { host: EDITOR_HOST, port: EDITOR_PORT, strictPort: true },
  build: { target: "es2023" },
});
