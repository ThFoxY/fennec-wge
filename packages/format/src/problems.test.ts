import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  createProblem,
  formatProblem,
  hasErrors,
  MAX_PROBLEMS,
  MAX_PROBLEMS_PER_FILE,
  PROBLEM_CODES,
  type Problem,
  ProblemList,
  sortProblems,
  toPrintable,
} from "./problems.ts";

describe("createProblem", () => {
  it("takes severity and fixability from the code", () => {
    expect(createProblem("not-canonical", { file: "fennec.json", line: 1 }, "m")).toEqual({
      code: "not-canonical",
      severity: "error",
      fixable: true,
      file: "fennec.json",
      line: 1,
      message: "m",
    });
    expect(createProblem("unknown-file", { file: "objects/a.txt" }, "m")).toMatchObject({
      severity: "warning",
      fixable: false,
    });
  });

  it("leaves out an unknown line or column", () => {
    const problem = createProblem("json-syntax", { file: "a", line: undefined }, "m");
    expect("line" in problem).toBe(false);
    expect("column" in problem).toBe(false);
  });

  it("uses kebab-case codes", () => {
    for (const code of Object.keys(PROBLEM_CODES)) expect(code).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });
});

describe("formatProblem", () => {
  it("prints path, line, column, severity, code and message", () => {
    const problem = createProblem(
      "duplicate-key",
      { file: "objects/a.object.json", line: 3, column: 5 },
      'The key "id" appears twice',
    );
    expect(formatProblem(problem)).toBe(
      'objects/a.object.json:3:5  error  duplicate-key  The key "id" appears twice',
    );
  });

  it("prints only the path when the line is unknown", () => {
    const problem = createProblem("missing-file", { file: "fennec.json" }, "Missing");
    expect(formatProblem(problem)).toBe("fennec.json  error  missing-file  Missing");
  });

  it("escapes control characters in the path and the message", () => {
    const problem = createProblem("unknown-file", { file: "scenes/a\nb" }, "Bad \u001b[31m");
    expect(formatProblem(problem)).toBe("scenes/a\\u000ab  warning  unknown-file  Bad \\u001b[31m");
  });
});

describe("toPrintable", () => {
  it("keeps ordinary text, accents and emoji unchanged", () => {
    const text = "Café 🦊 level-1.json";
    expect(toPrintable(text)).toBe(text);
  });

  it("doubles a backslash, so literal text never looks like an escape", () => {
    expect(toPrintable("a\\u001b")).toBe("a\\\\u001b");
    expect(toPrintable("a\u001b")).toBe("a\\u001b");
  });

  it.each([
    ["\t", "\\u0009"],
    ["\r", "\\u000d"],
    ["\u007f", "\\u007f"],
    ["\u009b", "\\u009b"],
    ["\u061c", "\\u061c"],
    ["\u200f", "\\u200f"],
    ["\u2028", "\\u2028"],
    ["\u202e", "\\u202e"],
    ["\u2067", "\\u2067"],
  ])("escapes %j", (char, escaped) => {
    expect(toPrintable(`a${char}b${char}`)).toBe(`a${escaped}b${escaped}`);
  });
});

describe("sortProblems", () => {
  it("sorts by file, line, column, code and message without changing the input", () => {
    const at = (file: string, line?: number, column?: number, message = "m"): Problem =>
      createProblem("invalid-value", { file, line, column }, message);
    const input = [
      at("b"),
      at("a", 2),
      at("a", 1, 5),
      at("a", 1, 2, "z"),
      at("a", 1, 2, "y"),
      at("a"),
    ];
    expect(sortProblems(input).map(formatProblem)).toEqual(
      [at("a"), at("a", 1, 2, "y"), at("a", 1, 2, "z"), at("a", 1, 5), at("a", 2), at("b")].map(
        formatProblem,
      ),
    );
    expect(input[0]?.file).toBe("b");
  });
});

describe("hasErrors", () => {
  it("is true only when a problem is an error", () => {
    const warning = createProblem("unknown-file", { file: "a" }, "m");
    const error = createProblem("json-syntax", { file: "a" }, "m");
    expect(hasErrors([])).toBe(false);
    expect(hasErrors([warning])).toBe(false);
    expect(hasErrors([warning, error])).toBe(true);
  });
});

describe("the CLI reference", () => {
  it("lists every problem code with its severity and fixability", () => {
    const reference = readFileSync(
      new URL("../../../docs/reference/cli.md", import.meta.url),
      "utf8",
    );
    const rows = [...reference.matchAll(/^\| `([a-z-]+)` +\| (\w+) +\| (\w+) +\|/gm)].map(
      ([, code, severity, fixable]) => [code, severity, fixable === "yes"],
    );
    expect(rows).toEqual(
      Object.entries(PROBLEM_CODES).map(([code, { severity, fixable }]) => [
        code,
        severity,
        fixable,
      ]),
    );
  });
});

describe("ProblemList", () => {
  const warning = (file: string) => createProblem("unknown-file", { file }, "w");
  const fixable = (file: string) => createProblem("not-canonical", { file }, "f");
  const blocking = (file: string) => createProblem("json-syntax", { file }, "b");

  it("keeps every problem under the limits, sorted", () => {
    const list = new ProblemList();
    list.addAll([warning("b"), warning("a")]);
    expect(list.toArray().map((problem) => problem.file)).toEqual(["a", "b"]);
    expect(list.hasErrors()).toBe(false);
  });

  it("keeps at most MAX_PROBLEMS_PER_FILE per file, then sums up the others", () => {
    const list = new ProblemList();
    for (let index = 0; index < MAX_PROBLEMS_PER_FILE + 5; index++) list.add(warning("a"));
    list.add(warning("b"));
    const problems = list.toArray();
    expect(problems).toHaveLength(MAX_PROBLEMS_PER_FILE + 2);
    expect(problems.filter((problem) => problem.file === "a")[0]?.message).toBe(
      "5 more problems in this file are not shown. Fix the others first, then check again",
    );
  });

  it("gives the summary the code of the most serious hidden problem", () => {
    const list = new ProblemList();
    for (let index = 0; index < MAX_PROBLEMS_PER_FILE; index++) list.add(warning("a"));
    list.addAll([warning("a"), fixable("a"), blocking("a"), fixable("a")]);
    const summary = list.toArray().find((problem) => problem.message.startsWith("4 more"));
    expect(summary).toMatchObject({ code: "json-syntax", severity: "error", fixable: false });
    expect(list.hasErrors()).toBe(true);
    expect(list.hasBlockingErrors()).toBe(true);
  });

  it("says when one problem is hidden", () => {
    const list = new ProblemList();
    for (let index = 0; index <= MAX_PROBLEMS_PER_FILE; index++) list.add(fixable("a"));
    expect(list.toArray()[0]?.message).toMatch(/^1 more problem in this file is not shown/);
    expect(list.hasErrors()).toBe(true);
    expect(list.hasBlockingErrors()).toBe(false);
  });

  it("keeps at most MAX_PROBLEMS in all", () => {
    const list = new ProblemList();
    const files = MAX_PROBLEMS / MAX_PROBLEMS_PER_FILE + 1;
    for (let file = 0; file < files; file++) {
      for (let index = 0; index < MAX_PROBLEMS_PER_FILE; index++) list.add(warning(`f${file}`));
    }
    const problems = list.toArray();
    expect(problems).toHaveLength(MAX_PROBLEMS + 1);
    expect(problems.filter((problem) => problem.file === `f${files - 1}`)).toHaveLength(1);
  });
});
