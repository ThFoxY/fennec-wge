/**
 * Validates a commit message header against Conventional Commits, with the
 * Fennec conventions from CONTRIBUTING.md: known type, optional kebab-case
 * scope, lowercase description, no final period, at most 100 characters.
 *
 * Usage (lefthook commit-msg hook): node scripts/check-commit-msg.ts <message-file>
 */
import { readFileSync } from "node:fs";

export const COMMIT_TYPES = [
  "feat",
  "fix",
  "docs",
  "style",
  "refactor",
  "perf",
  "test",
  "build",
  "ci",
  "chore",
  "revert",
] as const;

const MAX_HEADER_LENGTH = 100;
const HEADER_PATTERN = /^(?<type>[a-z]+)(?:\((?<scope>[^)]*)\))?(?<breaking>!)?: (?<subject>.+)$/;

/** Headers produced by Git itself, accepted as they are. */
const GIT_GENERATED = /^(?:Merge |Revert "|fixup! |squash! |amend! )/;

/** Returns null when the header is valid, or a message explaining the problem. */
export function validateHeader(header: string): string | null {
  if (GIT_GENERATED.test(header)) return null;
  if (header.length > MAX_HEADER_LENGTH) {
    return `header is ${header.length} characters long; the limit is ${MAX_HEADER_LENGTH}.`;
  }
  const match = HEADER_PATTERN.exec(header);
  if (!match?.groups) {
    return 'header must look like "type(scope): description", for example "feat(runtime): add seeded random".';
  }
  const { type = "", scope, subject = "" } = match.groups;
  if (!(COMMIT_TYPES as readonly string[]).includes(type)) {
    return `unknown type "${type}". Use one of: ${COMMIT_TYPES.join(", ")}.`;
  }
  if (scope !== undefined && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(scope)) {
    return `scope "${scope}" must be lowercase kebab-case, for example "plugins-core".`;
  }
  if (subject !== subject.toLowerCase()) {
    return "description must be lowercase.";
  }
  if (subject.endsWith(".")) {
    return "description must not end with a period.";
  }
  return null;
}

/** First non-comment line of a commit message file. */
export function readHeader(message: string): string {
  const line = message.split(/\r?\n/).find((l) => l.trim() !== "" && !l.startsWith("#"));
  return (line ?? "").trimEnd();
}

if (import.meta.main) {
  const file = process.argv[2];
  if (file === undefined) {
    console.error("Usage: node scripts/check-commit-msg.ts <message-file>");
    process.exit(2);
  }
  const header = readHeader(readFileSync(file, "utf8"));
  const problem = validateHeader(header);
  if (problem !== null) {
    console.error(`Invalid commit message: ${problem}`);
    console.error(`  > ${header}`);
    console.error("See CONTRIBUTING.md, section Commits.");
    process.exit(1);
  }
}
