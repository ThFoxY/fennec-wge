# Copilot instructions

Read [AGENTS.md](../AGENTS.md) at the repository root before any task. It is the single
source of truth for commands, architecture, rules and workflow. Detailed coding rules are in
[.claude/rules/](../.claude/rules/) and reusable procedures in
[.agents/skills/](../.agents/skills/).

The most important rules:

- Respect the layers: Authoring → Project → Runtime. Check with `pnpm check:layers`.
- No `Math.random`, `Date`, `performance.now` or timers in runtime or plugin logic.
- Conventional Commits, English, lowercase description.
- Run `pnpm verify` before saying a task is done.
