/**
 * Problems found in a project, as reported by `fennec check` (docs/adr/0040).
 */

/** How serious a problem is. Only errors make `fennec check` fail. */
export type ProblemSeverity = "error" | "warning";

/** What each problem code means. Codes are stable: never change the meaning of one. */
export const PROBLEM_CODES = {
  "unreadable-file": {
    severity: "error",
    fixable: false,
    summary: "A file is not valid UTF-8 text, or is a symbolic link, which Fennec never follows.",
  },
  "json-syntax": {
    severity: "error",
    fixable: false,
    summary: "A file is not valid JSON or JSON Lines.",
  },
  "duplicate-key": {
    severity: "error",
    fixable: false,
    summary: "The same key appears twice in one object, often after a Git merge.",
  },
  "missing-file": {
    severity: "error",
    fixable: false,
    summary:
      "A required file is missing, such as fennec.json, a scene's scene.json, or the image of an image settings file.",
  },
  "unsupported-version": {
    severity: "error",
    fixable: false,
    summary: "The project's format version is invalid or newer than this Fennec version.",
  },
  "invalid-value": {
    severity: "error",
    fixable: false,
    summary: "A value does not match the project format: wrong type, missing or unknown key.",
  },
  "duplicate-id": {
    severity: "error",
    fixable: false,
    summary: "Two entities share the same ID.",
  },
  "duplicate-name": {
    severity: "error",
    fixable: false,
    summary:
      "Two objects, folders, scenes, layers of one scene or event sheets of one scene have names that clash.",
  },
  "broken-reference": {
    severity: "error",
    fixable: false,
    summary:
      "An ID refers to an object, scene or layer that does not exist, or an object uses an image that does not exist.",
  },
  "event-syntax": {
    severity: "error",
    fixable: false,
    summary:
      "A line of an event sheet does not follow the event syntax, such as a misplaced or misspelled word.",
  },
  "event-reference": {
    severity: "error",
    fixable: false,
    summary:
      "An event sheet uses an object, condition or action that does not exist, or a built-in name that an object also has.",
  },
  "unknown-icon": {
    severity: "warning",
    fixable: false,
    summary: "A section of events has an icon that the editor does not have.",
  },
  "file-name-mismatch": {
    severity: "error",
    fixable: true,
    summary: "A file's name does not match the name of the entity it holds.",
  },
  "not-canonical": {
    severity: "error",
    fixable: true,
    summary: "A file is valid but not in canonical form, for example after a hand edit.",
  },
  "outdated-version": {
    severity: "warning",
    fixable: true,
    summary: "The project uses an older format version.",
  },
  "no-scene": {
    severity: "warning",
    fixable: false,
    summary: "The project has no scene, so the game cannot be played.",
  },
  "generated-file": {
    severity: "warning",
    fixable: true,
    summary: "The Fennec block in .gitignore or .gitattributes is missing or out of date.",
  },
  "unknown-file": {
    severity: "warning",
    fixable: false,
    summary:
      "A file in objects/, folders/, scenes/ or replays/ is not part of the format, or a name differs only by case.",
  },
} as const satisfies Record<
  string,
  { severity: ProblemSeverity; fixable: boolean; summary: string }
>;

/** Stable identifier of a kind of problem. */
export type ProblemCode = keyof typeof PROBLEM_CODES;

/** One problem found in a project. */
export interface Problem {
  readonly code: ProblemCode;
  readonly severity: ProblemSeverity;
  /** True when `fennec format` fixes it. */
  readonly fixable: boolean;
  /** Path of the file, relative to the project folder, with `/` separators. */
  readonly file: string;
  /** Line in the file, from 1, when known. */
  readonly line?: number;
  /** Column in the line, from 1, when known. */
  readonly column?: number;
  readonly message: string;
}

/** Where a problem is, in a file. */
export interface ProblemLocation {
  readonly file: string;
  readonly line?: number | undefined;
  readonly column?: number | undefined;
}

/** Creates a problem, with the severity and fixability of its code. */
export function createProblem(
  code: ProblemCode,
  location: ProblemLocation,
  message: string,
): Problem {
  const { severity, fixable } = PROBLEM_CODES[code];
  return {
    code,
    severity,
    fixable,
    file: location.file,
    ...(location.line === undefined ? {} : { line: location.line }),
    ...(location.column === undefined ? {} : { column: location.column }),
    message,
  };
}

/** Sorts problems by file, line and column, for stable output. */
export function sortProblems(problems: readonly Problem[]): Problem[] {
  return [...problems].sort(
    (a, b) =>
      compareText(a.file, b.file) ||
      (a.line ?? 0) - (b.line ?? 0) ||
      (a.column ?? 0) - (b.column ?? 0) ||
      compareText(a.code, b.code) ||
      compareText(a.message, b.message),
  );
}

/**
 * Formats a problem on one line: `path:line:column  severity  code  message`. Control
 * characters in the path or message are escaped, so a hostile file name cannot fake a line
 * or send commands to a terminal.
 */
export function formatProblem(problem: Problem): string {
  const where = [toPrintable(problem.file), problem.line, problem.column]
    .filter((part) => part !== undefined)
    .join(":");
  return `${where}  ${problem.severity}  ${problem.code}  ${toPrintable(problem.message)}`;
}

/**
 * Escapes the characters that could change how a line is shown in a terminal or a log:
 * control characters (C0, DEL, C1), line and paragraph separators, and bidirectional
 * formatting characters. Each becomes `\uXXXX`, and a backslash becomes `\\`, so escaped and
 * literal text never look the same. Every other character is kept.
 */
export function toPrintable(text: string): string {
  let result = "";
  let chunkStart = 0;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code !== BACKSLASH && !isUnprintable(code)) continue;
    const escaped = code === BACKSLASH ? "\\\\" : `\\u${code.toString(16).padStart(4, "0")}`;
    result += text.slice(chunkStart, index) + escaped;
    chunkStart = index + 1;
  }
  return chunkStart === 0 ? text : result + text.slice(chunkStart);
}

const BACKSLASH = 0x5c;

function isUnprintable(code: number): boolean {
  return (
    code < 0x20 ||
    (code >= 0x7f && code <= 0x9f) ||
    code === 0x061c ||
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x2028 && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  );
}

/** Most problems kept for one file. */
export const MAX_PROBLEMS_PER_FILE = 100;

/** Most problems kept for a whole project. */
export const MAX_PROBLEMS = 1000;

/** How serious a problem is, for choosing the code of a summary: higher is worse. */
function rank(problem: Problem): number {
  if (problem.severity === "warning") return 0;
  return problem.fixable ? 1 : 2;
}

/**
 * Collects problems, keeping at most `MAX_PROBLEMS_PER_FILE` per file and `MAX_PROBLEMS` in
 * all, so a hostile project can neither exhaust memory nor flood the output. Each file with
 * problems left out gets one more problem saying how many, with the code of the most
 * serious one, so exit codes stay right.
 */
export class ProblemList {
  private readonly kept: Problem[] = [];
  private readonly perFile = new Map<string, number>();
  private readonly hidden = new Map<string, { worst: Problem; count: number }>();
  private errors = false;
  private blockingErrors = false;

  /** Adds a problem, or counts it as hidden when its file or the project has enough. */
  add(problem: Problem): void {
    if (problem.severity === "error") {
      this.errors = true;
      if (!problem.fixable) this.blockingErrors = true;
    }
    const count = this.perFile.get(problem.file) ?? 0;
    if (count < MAX_PROBLEMS_PER_FILE && this.kept.length < MAX_PROBLEMS) {
      this.kept.push(problem);
      this.perFile.set(problem.file, count + 1);
      return;
    }
    const hidden = this.hidden.get(problem.file);
    if (hidden === undefined) {
      this.hidden.set(problem.file, { worst: problem, count: 1 });
    } else {
      hidden.count++;
      if (rank(problem) > rank(hidden.worst)) hidden.worst = problem;
    }
  }

  /** Adds every problem of a list. */
  addAll(problems: Iterable<Problem>): void {
    for (const problem of problems) this.add(problem);
  }

  /** Tells whether any problem added, kept or hidden, is an error. */
  hasErrors(): boolean {
    return this.errors;
  }

  /** Tells whether any problem added is an error that `fennec format` cannot fix. */
  hasBlockingErrors(): boolean {
    return this.blockingErrors;
  }

  /** The problems kept, then one summary per file with hidden problems, sorted. */
  toArray(): Problem[] {
    const summaries = [...this.hidden].map(([file, { worst, count }]) =>
      createProblem(
        worst.code,
        { file },
        `${count} more ${count === 1 ? "problem" : "problems"} in this file ${count === 1 ? "is" : "are"} not shown. Fix the others first, then check again`,
      ),
    );
    return sortProblems([...this.kept, ...summaries]);
  }
}

/** Tells whether any problem is an error. */
export function hasErrors(problems: readonly Problem[]): boolean {
  return problems.some((problem) => problem.severity === "error");
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
