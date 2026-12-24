#!/usr/bin/env node
/**
 * Entry point of the `fennec` command.
 */
import { runCli } from "./cli.ts";

// fennec test compiles event sheets with stripTypeScriptTypes, which Node.js still calls
// experimental (docs/adr/0065): that warning would show on every run. Every other warning
// goes to Node's own printer, which honors --no-warnings and NODE_NO_WARNINGS.
const printers = process.listeners("warning");
process.removeAllListeners("warning");
process.on("warning", (warning) => {
  if (warning.name === "ExperimentalWarning" && warning.message.includes("stripTypeScriptTypes")) {
    return;
  }
  for (const print of printers) print(warning);
});

process.exitCode = await runCli(process.argv.slice(2), {
  stdout: (line) => process.stdout.write(`${line}\n`),
  stderr: (line) => process.stderr.write(`${line}\n`),
  cwd: process.cwd(),
});
