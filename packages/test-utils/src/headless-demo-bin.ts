/**
 * Entry point of `pnpm demo:headless`. Exits with code 1 if the runtime is not
 * deterministic.
 */
import { runHeadlessDemo } from "./headless-demo.ts";

process.exitCode = runHeadlessDemo((line) => process.stdout.write(`${line}\n`)) ? 0 : 1;
