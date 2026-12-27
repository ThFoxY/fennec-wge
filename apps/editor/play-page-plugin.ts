/**
 * A Vite plugin that builds the script of the page that plays games (docs/adr/0076). An isolated
 * page has no origin, so a server must allow it to load modules, which the desktop app does not:
 * the page gets one classic script, `play.js`, in development too.
 */
import { fileURLToPath } from "node:url";
import { build, defaultClientConditions, type Plugin } from "vite";

const ENTRY = fileURLToPath(new URL("./src/play-page.ts", import.meta.url));

async function buildScript(): Promise<string> {
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: "warn",
    resolve: { conditions: ["@fennec-wge/source", ...defaultClientConditions] },
    build: {
      write: false,
      target: "es2023",
      lib: { entry: ENTRY, formats: ["iife"], name: "fennecPlay" },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  });
  const outputs = Array.isArray(result) ? result : [result];
  const files = outputs.flatMap((output) => ("output" in output ? output.output : []));
  const [script] = files;
  if (files.length !== 1 || script?.type !== "chunk") {
    throw new Error("The script of the play page must be one file");
  }
  return script.code;
}

/** Gives `play.js`: built once for the editor's build, and when it is asked for in development. */
export function playPage(): Plugin {
  /** Requests made during a build share it. */
  let building: Promise<string> | undefined;
  return {
    name: "fennec:play-page",
    configureServer(server) {
      server.middlewares.use("/play.js", (_request, response, next) => {
        building ??= buildScript().finally(() => {
          building = undefined;
        });
        building.then((code) => {
          response.setHeader("Content-Type", "text/javascript");
          response.end(code);
        }, next);
      });
    },
    async generateBundle() {
      this.emitFile({ type: "asset", fileName: "play.js", source: await buildScript() });
    },
  };
}
