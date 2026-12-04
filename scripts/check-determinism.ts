/**
 * Bans hidden sources of non-determinism in game logic code.
 * See .claude/rules/determinism.md and docs/adr/0009.
 *
 * Usage: node scripts/check-determinism.ts
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** Folders that hold game logic. Their code must be deterministic. */
export const LOGIC_ROOTS: readonly string[] = ["packages/runtime/src", "packages/plugins-core/src"];

/**
 * Folders inside LOGIC_ROOTS that talk to the host platform (frame timing, real
 * clock). They may use wall-clock APIs and must never change game state directly.
 */
export const HOST_DIRECTORIES: readonly string[] = ["packages/runtime/src/host"];

export interface BannedApi {
  pattern: RegExp;
  reason: string;
}

export const BANNED_APIS: readonly BannedApi[] = [
  { pattern: /\bMath\.random\b/, reason: "use the game's seeded random generator" },
  { pattern: /\bDate\.now\b/, reason: "game time is the tick count" },
  { pattern: /\bnew Date\b/, reason: "game time is the tick count" },
  { pattern: /\bperformance\.now\b/, reason: "game time is the tick count" },
  { pattern: /\bcrypto\.getRandomValues\b/, reason: "use the game's seeded random generator" },
  { pattern: /\bcrypto\.randomUUID\b/, reason: "use the game's seeded random generator" },
  { pattern: /\b(?:setTimeout|setInterval)\b/, reason: "schedule work in ticks, not in real time" },
  { pattern: /\brequestAnimationFrame\b/, reason: "only host code may drive frames" },
];

export interface Violation {
  line: number;
  api: string;
  reason: string;
}

/** Finds banned APIs in one source file. Comment-only lines are ignored. */
export function findViolations(source: string): Violation[] {
  const violations: Violation[] = [];
  const lines = source.split("\n");
  lines.forEach((text, index) => {
    const trimmed = text.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) return;
    for (const { pattern, reason } of BANNED_APIS) {
      const match = pattern.exec(text);
      if (match) violations.push({ line: index + 1, api: match[0], reason });
    }
  });
  return violations;
}

function isTestFile(path: string): boolean {
  return /\.test\.tsx?$/.test(path);
}

function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir).sort()) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) files.push(...listFiles(path));
    else if (/\.tsx?$/.test(entry) && !isTestFile(entry)) files.push(path);
  }
  return files;
}

/** Checks every logic file of the repository at `root`. */
export function checkRepository(root: string): string[] {
  const errors: string[] = [];
  for (const logicRoot of LOGIC_ROOTS) {
    for (const file of listFiles(join(root, logicRoot))) {
      const shown = relative(root, file).replaceAll("\\", "/");
      if (HOST_DIRECTORIES.some((dir) => shown.startsWith(`${dir}/`))) continue;
      for (const v of findViolations(readFileSync(file, "utf8"))) {
        errors.push(`${shown}:${v.line}: ${v.api} is banned in logic code (${v.reason}).`);
      }
    }
  }
  return errors;
}

if (import.meta.main) {
  const errors = checkRepository(process.cwd());
  if (errors.length > 0) {
    console.error(`Determinism check failed with ${errors.length} error(s):`);
    for (const error of errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  console.log("Determinism check passed.");
}
