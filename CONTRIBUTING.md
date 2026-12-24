# Contributing to Fennec

Thank you for helping build Fennec. This guide covers setup, the daily workflow and what a
pull request needs before it can merge. Please also read the
[code of conduct](CODE_OF_CONDUCT.md).

## Setup

You need:

- [Node.js](https://nodejs.org) 24 or later. The recommended version is in `.nvmrc` (26).
- [pnpm](https://pnpm.io) (the version is pinned in `package.json` → `packageManager`).
- Git.
- Only for the desktop app: the [Rust toolchain](https://rustup.rs) and the
  [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```sh
git clone https://github.com/ThFoxY/fennec-wge.git
cd fennec-wge
pnpm install     # also installs the Git hooks (Lefthook)
pnpm verify      # everything CI runs, except end-to-end tests
```

A [Dev Container](.devcontainer/devcontainer.json) is available if you prefer a ready-made
environment.

## Commands

| Command              | What it does                                              |
| -------------------- | --------------------------------------------------------- |
| `pnpm verify`        | Lint, type check, tests, replays, build, size budget      |
| `pnpm lint`          | Biome, layer boundaries, determinism rules, skills sync   |
| `pnpm format`        | Format and fix with Biome                                 |
| `pnpm typecheck`     | TypeScript, every package                                 |
| `pnpm test`          | Unit and integration tests (Vitest)                       |
| `pnpm test:coverage` | Tests with the coverage threshold                         |
| `pnpm build`         | Build every package                                       |
| `pnpm docs:dev`      | Run the docs site locally                                 |
| `pnpm fennec`        | Run the `fennec` CLI from source: `pnpm fennec check dir` |
| `pnpm demo:headless` | Run a sample simulation headless and print its hashes     |
| `pnpm demo:render`   | Open the render demo: WebGPU and WebGL2 side by side      |
| `pnpm editor:dev`    | Open the editor in the browser                            |
| `pnpm desktop:dev`   | Open the desktop app; needs Rust                          |
| `pnpm desktop:build` | Build the desktop app; needs Rust                         |
| `pnpm test:e2e`      | End-to-end tests of the demo and the editor (Playwright)  |
| `pnpm test:replays`  | Golden replays of the demo project (`fennec test`)        |
| `pnpm changeset`     | Record a user-facing change                               |
| `pnpm sync:skills`   | Copy `.agents/skills/` to `.claude/skills/`               |

## Workflow

1. Pick or open an issue. For a new feature, check [ROADMAP.md](ROADMAP.md) first.
2. Create a branch from `main`: `feat/m3-renderer`, `fix/…`, `docs/…`, `chore/…`.
3. Commit in small steps, one feature per commit (see below).
4. Open a pull request using the template. CI must be green on Windows, macOS and Linux.
5. A maintainer reviews it. Pull requests are squash-merged, so each one becomes a single
   commit on `main`.

`main` is protected and always releasable.

## Commits

Every commit follows [Conventional Commits](https://www.conventionalcommits.org), in
English. A Git hook checks it.

```
type(scope): description in lowercase, no final period
```

- **Types:** `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`,
  `chore`, `revert`. Add `!` after the scope for a breaking change.
- **Scope:** optional, lowercase kebab-case: a package (`runtime`, `plugins-core`), or an
  area (`repo`, `ci`, `adr`, `agents`, `docs`).
- **Description:** lowercase, imperative, at most 100 characters in total.

Examples: `feat(runtime): add seeded random generator`,
`fix(format): keep final newline in jsonl files`, `docs(adr): add replay file format`.

## Changesets

When a pull request changes the behavior of a package, add a changeset with
`pnpm changeset` and describe the change for users. Tests, refactors, CI and docs do not
need one. Changesets build the changelog at release time.

## Definition of done

Every pull request:

- [ ] adds or updates tests, and coverage stays above the threshold;
- [ ] passes CI on Windows, macOS and Linux;
- [ ] updates docs, and adds an ADR for any architecture decision;
- [ ] adds no lint warnings and no suppressions without a written reason;
- [ ] uses Conventional Commit messages;
- [ ] adds a changeset for user-facing changes.

## Architecture decisions

Significant decisions are recorded as ADRs in [docs/adr/](docs/adr/README.md). Write one
before or with the code that implements the decision. Copy
[the template](docs/adr/template.md) or use the `new-adr` agent skill.

## Working with AI agents

Fennec is developed with AI coding agents under human review. [AGENTS.md](AGENTS.md) is
the single source of truth for every agent (Claude Code, GitHub Copilot, Codex, …). If you
use an agent, make sure it reads that file. You are responsible for every line you submit,
whoever wrote it.

## License of contributions

Fennec needs no CLA and no DCO sign-off
([ADR-0029](docs/adr/0029-no-dco-or-cla.md)). By submitting a contribution, you agree that
it is licensed under the project's [MIT license](LICENSE).
