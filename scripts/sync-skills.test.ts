import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { diffTrees, listTree, syncTrees } from "./sync-skills.ts";

let root: string;

function write(path: string, content: string): void {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), content);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "fennec-skills-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("sync-skills", () => {
  it("reports missing, changed and extra files", () => {
    write("src/a/SKILL.md", "a");
    write("src/b/SKILL.md", "b");
    write("dst/b/SKILL.md", "old b");
    write("dst/c/SKILL.md", "c");
    expect(diffTrees(join(root, "src"), join(root, "dst"))).toEqual({
      missing: ["a/SKILL.md"],
      changed: ["b/SKILL.md"],
      extra: ["c/SKILL.md"],
    });
  });

  it("makes the target an exact copy of the source", () => {
    write("src/a/SKILL.md", "a");
    write("src/a/references/notes.md", "notes");
    write("dst/stale/SKILL.md", "stale");
    syncTrees(join(root, "src"), join(root, "dst"));
    expect(listTree(join(root, "dst"))).toEqual(["a/SKILL.md", "a/references/notes.md"]);
    expect(diffTrees(join(root, "src"), join(root, "dst"))).toEqual({
      missing: [],
      changed: [],
      extra: [],
    });
  });

  it("treats a missing folder as empty", () => {
    expect(listTree(join(root, "nothing"))).toEqual([]);
  });

  it("keeps the repository skills in sync", () => {
    const repo = join(import.meta.dirname, "..");
    expect(diffTrees(join(repo, ".agents/skills"), join(repo, ".claude/skills"))).toEqual({
      missing: [],
      changed: [],
      extra: [],
    });
  });
});
