/**
 * The `fennec` command line (docs/adr/0040).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { createEventsCheck } from "@fennec-wge/compiler";
import {
  formatProblem,
  formatProject,
  hasErrors,
  loadProject,
  type Problem,
  type PropertiesCheck,
  sortProblems,
  toPrintable,
} from "@fennec-wge/format";
import {
  CORE_BEHAVIOR_TYPES,
  CORE_EVENT_PROVIDERS,
  CORE_OBJECT_TYPES,
} from "@fennec-wge/plugins-core";
import { checkObjectProperties } from "@fennec-wge/runtime";
import { applyChanges } from "./apply-changes.ts";
import { ProjectFolderError } from "./file-system.ts";
import { readProjectFolder } from "./read-project-folder.ts";

/** Exit codes of the `fennec` command. */
export const EXIT_CODES = {
  /** No errors; warnings may have been printed. */
  ok: 0,
  /** The project has at least one error. */
  problems: 1,
  /** Usage error, or the folder cannot be read or written, or is not a project. */
  usage: 2,
  /** A bug in Fennec. */
  internal: 3,
} as const;

/** Prefix of the built-in object and behavior types, which all come with the CLI. */
const BUILT_IN_PREFIX = "fennec.";

/**
 * Checks object and behavior properties with the built-in plugins; other types are not
 * checked yet. A type in the built-in namespace that no built-in has is a typo, reported
 * here rather than when the game starts.
 */
const checkProperties: PropertiesCheck = (object, images) => {
  const known = CORE_OBJECT_TYPES.some((objectType) => objectType.type === object.type);
  if (!known && object.type.startsWith(BUILT_IN_PREFIX)) {
    const names = CORE_OBJECT_TYPES.map((objectType) => objectType.type).join(", ");
    return [
      {
        path: [],
        code: "invalid-value",
        message: `There is no built-in object type "${object.type}". The built-in types are ${names}`,
      },
    ];
  }
  const typos = (object.behaviors ?? []).flatMap((behavior, index) =>
    behavior.type.startsWith(BUILT_IN_PREFIX) &&
    !CORE_BEHAVIOR_TYPES.some((behaviorType) => behaviorType.type === behavior.type)
      ? [
          {
            path: [],
            behavior: index,
            code: "invalid-value" as const,
            message: `There is no built-in behavior type "${behavior.type}". The built-in types are ${CORE_BEHAVIOR_TYPES.map((behaviorType) => behaviorType.type).join(", ")}`,
          },
        ]
      : [],
  );
  return [
    ...typos,
    ...checkObjectProperties(CORE_OBJECT_TYPES, object, images, CORE_BEHAVIOR_TYPES),
  ];
};

/** Checks event sheets with the built-in objects and providers (docs/adr/0055). */
const checkEvents = createEventsCheck({
  objectTypes: CORE_OBJECT_TYPES,
  providers: CORE_EVENT_PROVIDERS,
  behaviorTypes: CORE_BEHAVIOR_TYPES,
});

/** Where to report a bug. */
const ISSUES_URL = "https://github.com/ThFoxY/fennec-wge/issues";

/** Where the CLI prints, and the folder relative paths start from. */
export interface CliIo {
  readonly stdout: (line: string) => void;
  readonly stderr: (line: string) => void;
  readonly cwd: string;
}

export const HELP = `Usage: fennec <command> [folder]

Commands:
  check [folder]   Report problems in a Fennec project. Changes nothing.
  format [folder]  Rewrite the project in canonical form: fix formatting,
                   rename files after their entity, update generated Git files.

The folder defaults to the current folder.

Options:
  -h, --help       Show this help.
  -v, --version    Show the Fennec version.

Exit codes: 0 no errors, 1 the project has errors, 2 usage error or disk error,
3 internal error.`;

/**
 * Runs the CLI with the given arguments and returns the exit code. Never throws: a bug is
 * reported on stderr with exit code 3. Every printed line except the help has its control
 * characters escaped, since paths and messages can come from file names.
 */
export function runCli(args: readonly string[], io: CliIo): number {
  const printable: CliIo = {
    stdout: (line) => io.stdout(toPrintable(line)),
    stderr: (line) => io.stderr(toPrintable(line)),
    cwd: io.cwd,
  };
  try {
    return runCommand(args, io, printable);
  } catch (error) {
    const reason = error instanceof Error ? (error.stack ?? error.message) : String(error);
    io.stderr(`fennec: internal error. Please report it at ${ISSUES_URL}`);
    for (const line of reason.split("\n")) io.stderr(toPrintable(line));
    return EXIT_CODES.internal;
  }
}

function runCommand(args: readonly string[], raw: CliIo, io: CliIo): number {
  let parsed: ReturnType<typeof parseCommandLine>;
  try {
    parsed = parseCommandLine(args);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return usageError(io, error.message);
  }
  const { values, positionals } = parsed;
  if (values.help === true) {
    raw.stdout(HELP);
    return EXIT_CODES.ok;
  }
  if (values.version === true) {
    io.stdout(readVersion());
    return EXIT_CODES.ok;
  }
  const [command, folderArgument, ...extra] = positionals;
  if (command === undefined) return usageError(io, "Missing command.");
  if (command !== "check" && command !== "format")
    return usageError(io, `Unknown command "${command}".`);
  if (extra.length > 0) return usageError(io, `Too many arguments: ${extra.join(" ")}.`);

  const folder = resolve(io.cwd, folderArgument ?? ".");
  // Messages name the folder as typed, so logs never show an absolute path it did not have.
  const name = folderArgument ?? ".";
  try {
    // formatProblem already escapes its lines: print them as they are.
    const printProblem = (problem: Problem) => raw.stdout(formatProblem(problem));
    return command === "check"
      ? check(folder, name, io, printProblem)
      : format(folder, name, io, printProblem);
  } catch (error) {
    if (!(error instanceof ProjectFolderError)) throw error;
    io.stderr(`fennec: ${error.message}`);
    return EXIT_CODES.usage;
  }
}

function parseCommandLine(args: readonly string[]) {
  return parseArgs({
    args: [...args],
    allowPositionals: true,
    strict: true,
    options: {
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });
}

function usageError(io: CliIo, message: string): number {
  io.stderr(`fennec: ${message}`);
  io.stderr("Run fennec --help for usage.");
  return EXIT_CODES.usage;
}

function check(
  folder: string,
  name: string,
  io: CliIo,
  printProblem: (problem: Problem) => void,
): number {
  const read = readProjectFolder(folder, { name });
  const { imageHeaders } = read;
  const loaded = loadProject(read.files, { checkProperties, checkEvents, imageHeaders });
  const problems = sortProblems([...read.problems, ...loaded.problems]);
  for (const problem of problems) printProblem(problem);
  io.stdout(summarize(problems, read.files.size));
  return problems.some((problem) => problem.severity === "error")
    ? EXIT_CODES.problems
    : EXIT_CODES.ok;
}

function format(
  folder: string,
  name: string,
  io: CliIo,
  printProblem: (problem: Problem) => void,
): number {
  const read = readProjectFolder(folder, { name });
  const { imageHeaders } = read;
  const result = formatProject(read.files, { checkProperties, checkEvents, imageHeaders });
  const problems = sortProblems([...read.problems, ...result.problems]);
  if (!result.ok || hasErrors(read.problems)) {
    for (const problem of problems) printProblem(problem);
    io.stdout("Nothing was changed: fix the errors above first, then run fennec format again.");
    return EXIT_CODES.problems;
  }
  const applied = applyChanges(folder, result);
  for (const warning of applied.warnings) io.stderr(`fennec: warning: ${warning}`);
  for (const path of result.write.keys()) io.stdout(`wrote    ${path}`);
  for (const path of result.remove) io.stdout(`removed  ${path}`);
  // Problems formatting fixed are gone; the others (such as unknown files) stay worth seeing.
  for (const problem of problems.filter((problem) => !problem.fixable)) printProblem(problem);
  const changed = result.write.size + result.remove.length;
  io.stdout(
    changed === 0
      ? "Already in canonical form."
      : `Formatted the project: ${plural(changed, "file")} changed.`,
  );
  return EXIT_CODES.ok;
}

function summarize(problems: readonly Problem[], fileCount: number): string {
  const errors = problems.filter((problem) => problem.severity === "error").length;
  const warnings = problems.length - errors;
  if (problems.length === 0) return `No problems found in ${plural(fileCount, "file")}.`;
  const fixable = problems.some((problem) => problem.fixable)
    ? " Run fennec format to fix the fixable ones."
    : "";
  return `${plural(errors, "error")}, ${plural(warnings, "warning")}.${fixable}`;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function readVersion(): string {
  const manifest = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  ) as {
    version: string;
  };
  return manifest.version;
}
