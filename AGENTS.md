# AGENTS.md

Instructions for every AI coding agent working on this repository (Claude Code, GitHub
Copilot, Codex and others). This file is the single source of truth; agent-specific files
only point here.

## Project

Fennec is an open-source (MIT) 2D game engine for game jams: a browser editor, an
event-based logic system (conditions, actions, implicit picking) compiled to TypeScript, a
deterministic runtime with record and replay, and a Git-friendly text project format.

- Vision and users: [PRODUCT.md](PRODUCT.md)
- Packages, layers, data flow: [ARCHITECTURE.md](ARCHITECTURE.md)
- Milestones and acceptance tests: [ROADMAP.md](ROADMAP.md)
- Decisions and their reasons: [docs/adr/](docs/adr/README.md)
- Human contributor guide: [CONTRIBUTING.md](CONTRIBUTING.md)

Development model: AI agents write the code; the maintainer reviews every pull request and
runs every milestone's acceptance test. Write code a reviewer can verify quickly.

## Commands

Run from the repository root. Node.js ≥ 24 and pnpm are required.

```sh
pnpm install            # install, and set up Git hooks
pnpm verify             # full local check: lint, typecheck, test:coverage, test:replays, build, check:size
pnpm lint               # biome ci + check:layers + check:determinism + check:skills
pnpm format             # biome check --write
pnpm typecheck          # tsc, root scripts and every package
pnpm test               # vitest run (all packages and scripts)
pnpm test packages/format       # run one package's tests
pnpm build              # build every package in dependency order
pnpm docs:dev           # docs site at localhost
pnpm fennec check <dir> # run the fennec CLI from source (check, format, test)
pnpm test:replays       # golden replays of the demo project (fennec test)
pnpm demo:headless      # run a sample simulation twice: same seed, same state hash
pnpm demo:render        # open the render demo: one game, WebGPU and WebGL2 side by side
pnpm editor:dev         # open the editor, served by Vite
pnpm desktop:dev        # open the desktop app (needs Rust; CONTRIBUTING.md)
pnpm test:e2e           # end-to-end tests of the render demo and the editor (Playwright)
pnpm sync:skills        # copy .agents/skills/ to .claude/skills/
pnpm changeset          # record a user-facing change
```

Before you say a task is done, run `pnpm verify` and report its real result.

## Repository map

```
packages/format        project schemas, serializer, migrations          (Project layer)
packages/compiler      event text → syntax tree → TypeScript module      (Project layer)
packages/runtime       tick loop, ECS, input, replay, headless           (Runtime layer)
packages/renderer      renderer interface + PixiJS v8 backend            (Runtime layer)
packages/plugins-core  built-in objects and behaviors                    (Runtime layer)
packages/cli           fennec check, format, test (later build)          (Authoring layer)
packages/test-utils    shared fixtures and replay helpers                (dev-only)
apps/editor            SolidJS editor: create, open, check, import images, edit scenes and events, play, save (Authoring layer)
apps/desktop           Tauri 2 shell around the editor; no logic of its own (Authoring layer)
apps/player            placeholder until M12
apps/docs              VitePress config; site content is in docs/
apps/demo              render demo and its Playwright end-to-end tests      (tooling)
docs/adr/              architecture decision records
scripts/               repository checks (TypeScript run by Node, no dependencies)
.agents/skills/        canonical agent skills (mirrored to .claude/skills/)
.claude/rules/         detailed coding rules (read the ones that apply)
```

## Rules that must never be broken

1. **Layers.** A package imports only from its own layer or lower ones: Authoring → Project
   → Runtime. Never reach into another package with a relative path. Declare every internal
   dependency in `package.json`. A new package needs a layer in `scripts/check-layers.ts`.
2. **Determinism.** In `packages/runtime/src` and `packages/plugins-core/src`, never use
   `Math.random`, `Date`, `performance.now`, timers, `requestAnimationFrame` or
   `crypto` randomness. Use the seeded generator and the tick count. Only
   `packages/runtime/src/host/` may touch the real clock. Details:
   [.claude/rules/determinism.md](.claude/rules/determinism.md).
3. **Project format.** Output must be deterministic: same input, same bytes. No timestamps
   or editor state in tracked files. Details:
   [.claude/rules/file-format.md](.claude/rules/file-format.md).
4. **Do not weaken the quality bar.** Do not skip, delete or loosen tests to make them pass,
   lower coverage thresholds or size budgets, or add `biome-ignore` / `@ts-expect-error`
   without a written reason on the same line. If a check is wrong, say so and fix the check
   in its own commit.
5. **Independence.** Never copy code, assets, file formats or branding from Clickteam or
   any other engine ([ADR-0005](docs/adr/0005-independence-from-clickteam.md)).
6. **No secrets, no private data.** The repository is public. Never commit tokens, `.env`
   files, personal emails or private information.
7. **Accepted ADRs are not edited.** To change a decision, write a new ADR that supersedes
   it. A change of architecture without an ADR is not done.

## Coding rules

Read the rule files that apply to your task:

| File                                                                 | Covers                                               |
| -------------------------------------------------------------------- | ---------------------------------------------------- |
| [.claude/rules/code-style.md](.claude/rules/code-style.md)           | TypeScript style, naming, modules, errors, comments  |
| [.claude/rules/testing.md](.claude/rules/testing.md)                 | What to test, how, coverage, golden replays          |
| [.claude/rules/api-conventions.md](.claude/rules/api-conventions.md) | Public APIs, package exports, plugin API, versioning |
| [.claude/rules/determinism.md](.claude/rules/determinism.md)         | Runtime and plugin logic code                        |
| [.claude/rules/file-format.md](.claude/rules/file-format.md)         | Game project files, serializer, migrations           |

## Workflow

- **Sessions and milestones.** A session is one focused piece of work on one branch,
  usually ending in one pull request. Before starting, read the milestone spec in
  ROADMAP.md: goal, scope, out of scope, ADRs to write, acceptance test. Stay in scope; put
  new questions in the "Open questions" section of ROADMAP.md.
- **Branches.** `feat/m<N>-<topic>`, `fix/<topic>`, `docs/<topic>`, `chore/<topic>`.
  Never work directly on `main`.
- **Commits.** Conventional Commits, English, lowercase description, one feature per commit:
  `feat(runtime): add seeded random generator`. Allowed types and scopes: see
  CONTRIBUTING.md. A hook rejects invalid messages.
- **Ask before** adding a runtime dependency, changing a public API, changing the project
  format, or doing anything outside the milestone's scope.
- **Changesets.** Add one (`pnpm changeset`) for every user-facing change to a package.
- **Docs.** Update the docs that your change makes wrong, in the same pull request.

## Definition of done

- Tests added or updated; `pnpm verify` passes.
- CI green on Windows, macOS and Linux.
- Docs and ADRs updated.
- No new lint warnings or unexplained suppressions.
- Conventional Commit messages.
- Summary for the reviewer: what changed, how it was tested, what is left.

## Skills

Reusable procedures live in `.agents/skills/` (edit there only; `.claude/skills/` is a
generated copy):

| Skill                | Use it to                                                  |
| -------------------- | ---------------------------------------------------------- |
| `new-milestone`      | Start a milestone: branch, spec check, ADR list, task plan |
| `new-adr`            | Write a new architecture decision record                   |
| `add-builtin-object` | Add a built-in object or behavior to `plugins-core`        |
| `release`            | Prepare a versioned release with Changesets                |
| `deploy`             | Deploy the docs site and check the deployment              |
