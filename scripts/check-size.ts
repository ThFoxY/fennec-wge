/**
 * Checks built bundles against the gzip budgets in size-budget.json.
 * Run after `pnpm build`.
 *
 * Usage: node scripts/check-size.ts
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

export interface Budget {
  name: string;
  /** Folder of built JavaScript, relative to the repository root. */
  path: string;
  maxGzipBytes: number;
  /** Why the budget is what it is, when it was raised. */
  reason?: string;
}

/** Gzip size of every .js file under `dir`, summed. Source maps are not counted. */
export function gzipSizeOfDir(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) total += gzipSizeOfDir(path);
    else if (entry.endsWith(".js")) total += gzipSync(readFileSync(path), { level: 9 }).length;
  }
  return total;
}

export function formatBytes(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KiB`;
}

/** Returns one report line per budget, and whether all budgets pass. */
export function checkBudgets(
  root: string,
  budgets: readonly Budget[],
): { ok: boolean; lines: string[] } {
  let ok = true;
  const lines: string[] = [];
  for (const budget of budgets) {
    const dir = join(root, budget.path);
    if (!existsSync(dir)) {
      ok = false;
      lines.push(`FAIL ${budget.name}: ${budget.path} not found. Run \`pnpm build\` first.`);
      continue;
    }
    const size = gzipSizeOfDir(dir);
    const pass = size <= budget.maxGzipBytes;
    ok &&= pass;
    lines.push(
      `${pass ? "ok  " : "FAIL"} ${budget.name}: ${formatBytes(size)} gzip ` +
        `(budget ${formatBytes(budget.maxGzipBytes)})`,
    );
  }
  return { ok, lines };
}

if (import.meta.main) {
  const root = process.cwd();
  const config = JSON.parse(readFileSync(join(root, "size-budget.json"), "utf8")) as {
    budgets: Budget[];
  };
  const { ok, lines } = checkBudgets(root, config.budgets);
  for (const line of lines) console.log(line);
  if (!ok) {
    console.error("Size budget exceeded. See size-budget.json.");
    process.exit(1);
  }
}
