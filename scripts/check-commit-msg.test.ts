import { describe, expect, it } from "vitest";
import { readHeader, validateHeader } from "./check-commit-msg.ts";

describe("validateHeader", () => {
  it.each([
    "feat(runtime): add seeded random generator",
    "fix: handle empty event sheets",
    "chore(repo)!: drop node 22 support",
    "ci(github): run tests on windows, macos and linux",
    "docs(adr): record d01 to d29",
    "Merge branch 'main' into feat/m1-format",
    'Revert "feat(runtime): add seeded random generator"',
    "fixup! feat(runtime): add seeded random generator",
  ])("accepts %s", (header) => {
    expect(validateHeader(header)).toBeNull();
  });

  it.each([
    ["Add a feature", "must look like"],
    ["feature(runtime): add x", 'unknown type "feature"'],
    ["feat(Runtime): add x", "kebab-case"],
    ["feat(runtime): Add x", "lowercase"],
    ["feat(runtime): add x.", "period"],
    [`feat: ${"x".repeat(100)}`, "limit is 100"],
  ])("rejects %s", (header, reason) => {
    expect(validateHeader(header)).toContain(reason);
  });
});

describe("readHeader", () => {
  it("skips comments and blank lines", () => {
    expect(readHeader("# comment\n\nfeat: add x\n\nbody\n")).toBe("feat: add x");
  });
});
