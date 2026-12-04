/**
 * Claude Code PostToolUse hook for Edit and Write: formats the written file with Biome.
 * Files Biome does not handle are ignored. Never blocks: formatting problems are
 * reported by `pnpm lint`.
 * Declared in .claude/settings.json. See docs/adr/0034.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const FORMATTED_EXTENSIONS = /\.(?:[cm]?[jt]sx?|json|jsonc|css)$/;

export function shouldFormat(filePath: string): boolean {
  return (
    FORMATTED_EXTENSIONS.test(filePath) && !/(?:^|[\\/])(?:node_modules|dist)[\\/]/.test(filePath)
  );
}

if (import.meta.main) {
  const input = JSON.parse(readFileSync(0, "utf8")) as { tool_input?: { file_path?: string } };
  const filePath = input.tool_input?.file_path;
  const projectDir = process.env["CLAUDE_PROJECT_DIR"] ?? process.cwd();
  const biome = join(projectDir, "node_modules", "@biomejs", "biome", "bin", "biome");
  if (filePath !== undefined && shouldFormat(filePath) && existsSync(biome)) {
    spawnSync(
      process.execPath,
      [biome, "format", "--write", "--no-errors-on-unmatched", filePath],
      { cwd: projectDir, stdio: "ignore" },
    );
  }
}
