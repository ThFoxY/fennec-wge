/**
 * @fennec-wge/cli: the `fennec` command line. `fennec check` reports problems in a project;
 * `fennec format` rewrites it in canonical form (docs/adr/0040); `fennec test` runs its
 * replays (docs/adr/0065).
 */
export { type ApplyResult, applyChanges, type FolderChanges } from "./apply-changes.ts";
export { type CliIo, EXIT_CODES, HELP, runCli } from "./cli.ts";
export { ProjectFolderError } from "./file-system.ts";
export { DEFAULT_READ_LIMITS, type ReadLimits } from "./project-rules.ts";
export { type ReadOptions, type ReadResult, readProjectFolder } from "./read-project-folder.ts";
