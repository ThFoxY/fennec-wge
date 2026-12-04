@AGENTS.md

## Claude Code specifics

- **Rules.** `.claude/rules/*.md` load automatically when you work on matching paths.
- **Subagents** (`.claude/agents/`): `code-reviewer` before opening a pull request,
  `security-auditor` for anything touching input, files, network or dependencies,
  `test-writer` for new tests, `docs-keeper` to update docs after a change, `perf-auditor`
  for runtime, renderer and bundle-size work.
- **Skills.** `.claude/skills/` is generated from `.agents/skills/` by `pnpm sync:skills`.
  Edit the canonical copy only.
- **Hooks** (`.claude/settings.json`): `validate-bash.ts` blocks dangerous shell commands
  before they run; `format-on-write.ts` formats each file you write with Biome.
- **MCP servers** (`.mcp.json`): Playwright to drive the editor and exported games; GitHub
  for issues and pull requests (needs `GITHUB_PERSONAL_ACCESS_TOKEN` in your environment).
- **Personal notes** go in `CLAUDE.local.md` and personal settings in
  `.claude/settings.local.json`. Both are git-ignored.
