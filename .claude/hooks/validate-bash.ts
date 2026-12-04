/**
 * Claude Code PreToolUse hook for Bash: blocks dangerous or off-workflow commands.
 * Exit code 2 blocks the command and shows the reason to Claude.
 * Declared in .claude/settings.json. See docs/adr/0034.
 */
import { readFileSync } from "node:fs";

export interface BlockRule {
  pattern: RegExp;
  reason: string;
}

export const BLOCK_RULES: readonly BlockRule[] = [
  {
    pattern: /\brm\s+(?:-[a-zA-Z]*[rf][a-zA-Z]*\s+)+(?:\/|~|\*|\.{1,2})(?:\s|$|\/\s|\/$)/,
    reason: "Recursive delete of a root, home or whole working folder.",
  },
  {
    pattern: /\bgit\s+push\b(?=.*(?:\s--force(?!-with-lease)\b|\s-f\b))/,
    reason: "Force push. Use --force-with-lease on your own branch, never on main.",
  },
  {
    pattern: /\bgit\s+push\b.*\s(?:origin\s+)?(?:HEAD:)?main\b/,
    reason: "Direct push to main. Open a pull request instead.",
  },
  {
    pattern: /--no-verify\b|\bgit\s+commit\b.*\s-[a-zA-Z]*n[a-zA-Z]*\b/,
    reason: "Skipping Git hooks. Fix the failing check instead.",
  },
  {
    pattern: /(?:^|[;&|]\s*)(?:npm|yarn|bun)\s+(?:install|i|add|ci)\b/,
    reason: "This repository uses pnpm. Use `pnpm install` or `pnpm add`.",
  },
  {
    pattern: /\b(?:curl|wget)\b[^|]*\|\s*(?:ba|z)?sh\b/,
    reason: "Piping a download into a shell.",
  },
  {
    pattern: /(?:^|\s)(?:cat|less|more|head|tail|type)\s+[^|;&]*\.env(?:\.[\w-]+)?(?:\s|$)/,
    reason: "Reading a .env file. Secrets must not enter the conversation.",
  },
];

/** Returns the reason a command is blocked, or null when it may run. */
export function checkCommand(command: string): string | null {
  for (const rule of BLOCK_RULES) {
    if (rule.pattern.test(command)) return rule.reason;
  }
  return null;
}

if (import.meta.main) {
  const input = JSON.parse(readFileSync(0, "utf8")) as { tool_input?: { command?: string } };
  const command = input.tool_input?.command ?? "";
  const reason = checkCommand(command);
  if (reason !== null) {
    console.error(`Blocked by .claude/hooks/validate-bash.ts: ${reason}`);
    process.exit(2);
  }
}
