/**
 * Keeps .claude/skills/ an exact copy of the canonical .agents/skills/.
 * See docs/adr/0031-agent-skills-location.md.
 *
 * Usage:
 *   node scripts/sync-skills.ts           copy .agents/skills/ to .claude/skills/
 *   node scripts/sync-skills.ts --check   fail if the two folders differ (CI)
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";

export const SOURCE_DIR = ".agents/skills";
export const TARGET_DIR = ".claude/skills";

/** Lists every file under `dir`, as sorted paths relative to `dir`, with "/" separators. */
export function listTree(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  const walk = (current: string) => {
    for (const entry of readdirSync(current)) {
      const path = join(current, entry);
      if (statSync(path).isDirectory()) walk(path);
      else files.push(relative(dir, path).replaceAll("\\", "/"));
    }
  };
  walk(dir);
  return files.sort();
}

export interface TreeDiff {
  missing: string[];
  changed: string[];
  extra: string[];
}

/** Compares the target tree with the source tree. */
export function diffTrees(source: string, target: string): TreeDiff {
  const sourceFiles = listTree(source);
  const targetFiles = new Set(listTree(target));
  const diff: TreeDiff = { missing: [], changed: [], extra: [] };
  for (const file of sourceFiles) {
    if (!targetFiles.has(file)) diff.missing.push(file);
    else if (!readFileSync(join(source, file)).equals(readFileSync(join(target, file)))) {
      diff.changed.push(file);
    }
    targetFiles.delete(file);
  }
  diff.extra = [...targetFiles].sort();
  return diff;
}

/** Makes `target` an exact copy of `source`. */
export function syncTrees(source: string, target: string): void {
  rmSync(target, { recursive: true, force: true });
  for (const file of listTree(source)) {
    const destination = join(target, file);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, readFileSync(join(source, file)));
  }
}

if (import.meta.main) {
  const root = process.cwd();
  const source = join(root, SOURCE_DIR);
  const target = join(root, TARGET_DIR);
  if (process.argv.includes("--check")) {
    const { missing, changed, extra } = diffTrees(source, target);
    const problems = [
      ...missing.map((f) => `missing in ${TARGET_DIR}: ${f}`),
      ...changed.map((f) => `differs from ${SOURCE_DIR}: ${f}`),
      ...extra.map((f) => `not in ${SOURCE_DIR}: ${f}`),
    ];
    if (problems.length > 0) {
      console.error("Skills are out of sync. Edit .agents/skills/, then run `pnpm sync:skills`.");
      for (const problem of problems) console.error(`  - ${problem}`);
      process.exit(1);
    }
    console.log("Skills are in sync.");
  } else {
    syncTrees(source, target);
    console.log(`Copied ${listTree(source).length} file(s) from ${SOURCE_DIR} to ${TARGET_DIR}.`);
  }
}
