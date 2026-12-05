# ADR-0034: Write repository scripts and agent hooks in TypeScript, not shell

- Status: Accepted
- Date: 2026-12-04
- Deciders: @ThFoxY

## Context

Contributors and CI run Windows, macOS and Linux. Shell scripts and tools such as `jq` behave differently or are missing on Windows.

## Decision

Repository scripts (`scripts/`) and Claude Code hooks (`.claude/hooks/`) are TypeScript files run directly by Node.js, with no dependency beyond Node.js built-ins.

## Consequences

- The project brief's example hook names (`validate-bash.sh`, `format-on-write.sh`) become `.ts` files.
