# ADR-0031: Keep agent skills in .agents/skills, mirrored to .claude/skills

- Status: Accepted
- Date: 2026-12-04
- Deciders: @ThFoxY

## Context

Contributors use different coding agents. Codex and GitHub Copilot read project skills from `.agents/skills/`; Claude Code reads only `.claude/skills/`. Symbolic links are unreliable on Windows checkouts.

## Decision

The canonical skills live in `.agents/skills/<name>/SKILL.md`. `.claude/skills/` is an exact generated copy, written by `pnpm sync:skills`. CI (`pnpm check:skills`) fails if the two differ, and a pre-commit hook re-syncs them.

## Consequences

- Never edit `.claude/skills/` by hand.
- Other agent-specific files point to AGENTS.md instead of duplicating content.
