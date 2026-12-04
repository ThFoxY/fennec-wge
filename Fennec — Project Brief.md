# Fennec — Project Brief

Nov 29, 2026 · @ThFoxY\_oof

## 1. Overview

Fennec is an open-source 2D game engine (3D later) built for game jams: fast to start, fast to run, and safe for teams working together through Git.

It keeps the teaching value of event-based tools like Clickteam Fusion 2.5. It takes nothing else from them: no code, no assets, no file format, no branding.

| Item | Value |
| --- | --- |
| Name | Fennec (the fennec fox is the icon) |
| Tagline (draft) | The game engine for game jams. Small, fast, team-ready. |
| License | MIT |
| Repository | GitHub, under the ThFoxY account; npm scope @fennec-wge/\* (Fennec Web-based Game Engine) |
| Language | English everywhere: code, docs, commits, issues |
| Development model | AI-driven, human-supervised: AI agents write the code, David reviews and validates every milestone |
| Primary users | Game jam teams and solo jammers, from beginners to experienced devs |
| Secondary users | Teachers and learners who want a clear, documented engine |

**Why it exists.** Big engines add setup time, bloat and complexity a 48-hour jam cannot afford. Event-based engines are fast to learn but handle team work poorly. Fennec aims to be both quick to learn and built for teams from day one.

**What success looks like for v0.1.** A solo developer builds a small platformer without writing code. They export it to the web and to Windows, macOS and Linux. Replaying a recorded session gives the same final state every time.

## 2. Product pillars and differentiators

Fennec's main differentiator is team work through standard Git, with no merge pain. Determinism and jam speed come right after.

**Pillar 1: team-ready through Git.**

- Work happens the usual way: branch, commit, pull request, review, merge. GitHub, GitLab or any Git host.
- Every project file is text, one file per entity, with stable IDs and deterministic output.
- Merge conflicts should be rare. When they happen, they must be easy to read and resolve.
- Full history is free and unlimited, because it is Git.
- No real-time collaboration is planned. This is a deliberate choice.

**Pillar 2: deterministic and replayable.**

- The same inputs always produce the same game state.
- Any play session can be recorded and replayed exactly.
- The "happens once in five runs" bug becomes reproducible every time.

**Pillar 3: jam-speed.**

- The editor runs in the browser with no install. The desktop app is a small download.
- Preview in one click, with hot reload.
- Core features are built in, not paid extensions.

**Pillar 4: learnable and documented.**

- Visual events for beginners, with a readable text form for advanced users.
- Every feature is documented for humans and for AI agents.

**How Fennec compares on team work:**

| Engine | Team work and history today | Fennec's answer |
| --- | --- | --- |
| GDevelop | No full built-in collaboration; teams sync with Git in multiple-files mode ([forum](https://forum.gdevelop.io/t/how-can-i-use-gdevelop-with-my-development-team/31700)). Version history and project sharing are paid, with history limited by plan ([pricing](https://gdevelop.io/pricing/business)). | Git-native format, free history |
| GameMaker | Adding a resource to the same folder on two branches is a merge conflict by default ([YY-YAML](https://github.com/GameMakerDiscord/YY-YAML)). | One file per entity, merge-friendly ordering |
| Construct 3 | Proprietary; points teams to GitHub ([tutorial](https://construct.net/en/tutorials/collaborate-construct-2390/page-6)). | Open source, Git-first by design |
| Clickteam Fusion 2.5 | Binary .mfa project file. | Text files only |

**Built in, not paid add-ons (planned).** Autotiles (v0.2), save and load, gamepad input, scene transitions, particles, a visual debugger for picked instances, free export to every supported target.

## 3. Lessons from Clickteam Fusion 2.5

Fennec keeps Fusion's core idea (conditions, actions, implicit object picking) and fixes the limits that made it hard to scale.

Fusion 2.5 shipped in 2013 as the successor to Multimedia Fusion 2. It is still maintained, and Fusion 3 is in development ([Wikipedia](https://en.wikipedia.org/wiki/Clickteam), [Clickteam devlog](https://clickteam.itch.io/clickteam-fusion/devlog)).

| Fusion limitation | Fennec's answer |
| --- | --- |
| Binary .mfa project, impossible to diff or merge | Text files, one per entity, deterministic serialization |
| Windows-only editor | Web editor, runs on any OS |
| Extensions are native DLLs, rewritten per exporter ([NuclearRT notes](https://nuclearrt.pages.dev/)) | Extensions are TypeScript modules that run on every target |
| Logic tied to frame rate | Fixed timestep, logic decoupled from rendering |
| Object picking is powerful but opaque | Picked instances visible in the editor and debugger |
| Alterable values named by letter, untyped | Named, typed variables |
| Loops through "fastloop" workarounds | Native for-each and functions |
| Paid exporters | Every export target is free |
| No headless mode, no automated tests | Headless runtime and CLI, built to be tested |
| Closed source | MIT, open to contributions |

**Kept on purpose.**

- Events as condition plus action lines, read top to bottom.
- Implicit object picking: a condition filters which instances its actions affect.
- Ready-made behaviors (8-direction, platform) that work with zero configuration and can be rebuilt with events.

## 4. Architecture and tech stack

Fennec is a TypeScript monorepo in four layers; each layer may only import from the layers below it, and CI checks that boundary.

&#91;embedded content: Fennec architecture · 4 layers, 11 parts\]

The game project is the shared contract: the editor and CLI write it, the compiler and runtime read it.

**Tech stack.**

| Area | Choice | Why |
| --- | --- | --- |
| Language | TypeScript, strict mode | Known stack, strong typing |
| Package manager | pnpm workspaces | Fast, disk-efficient, strict |
| Build | Vite | Fast builds and dev server |
| Editor UI | SolidJS | Fine-grained reactivity, small runtime |
| Desktop | Tauri 2 | Small binaries on all desktop OSes |
| 2D rendering | PixiJS v8 behind a Fennec renderer interface | WebGPU with WebGL2 fallback, swappable |
| 3D (later) | Same renderer interface, backend chosen by ADR | Planned, not built |
| Schema validation | Valibot | Small, typed schemas |
| Lint and format | Biome | One fast tool |
| Unit and integration tests | Vitest | Native to Vite |
| End-to-end tests | Playwright | Editor and exported games, several browsers |
| Regression tests | Golden replays | Gameplay never changes silently |
| CI | GitHub Actions, Windows + macOS + Linux | Proves cross-OS support |
| Versioning | Changesets, Conventional Commits | Generated changelog |
| Git hooks | Lefthook | Single binary, fast |
| Docs site | VitePress | Markdown, light |

**Install footprint.** Players need nothing but a browser or the desktop player. Editor users need a browser or the desktop app. Contributors need Node.js (active LTS) and pnpm. Only desktop builds need the Rust toolchain.

**Proposed repository layout.**

```
fennec/
  apps/
    editor/            SolidJS editor (web)
    desktop/           Tauri shell around the editor
    player/            Desktop player for exported games
    docs/              VitePress documentation site
  packages/
    format/            Schemas, serializer, migrations
    compiler/          Event parser and TypeScript code generator
    runtime/           Loop, ECS, input, replay
    renderer/          Renderer interface and PixiJS backend
    plugins-core/      Built-in objects and behaviors
    cli/               fennec check, build, test
    test-utils/        Shared fixtures and replay helpers
  examples/
    platformer/        Reference game, covered by golden replays
  docs/adr/            Architecture decision records
  .github/             Workflows, templates, Copilot instructions
  .claude/             Agent settings, rules, agents, hooks
  AGENTS.md  CLAUDE.md  README.md  PRODUCT.md  DESIGN.md
  ARCHITECTURE.md  ROADMAP.md  CONTRIBUTING.md  SECURITY.md
```

## 5. Project format and Git workflow

A Fennec game project is a plain folder of text files, designed so that two people editing different things never conflict. Each rule below will be confirmed by an ADR during M1.

**Proposed layout of a game project.**

```
my-game/
  fennec.json              project manifest: name, format version, settings
  objects/
    player.object.json     one file per object definition
    coin.object.json
  scenes/
    level-1/
      scene.json           scene settings and layers
      instances.jsonl      one instance per line, sorted by ID
      level-1.events       event sheet in Fennec event syntax
  assets/
    sprites/  sounds/  tilesets/
  .gitattributes           generated by Fennec
  .gitignore               generated by Fennec
  .fennec/                 local cache and editor state, never committed
```

**Merge-safety rules.**

1. Stable IDs. Every entity gets a unique, random ID at creation. References always use IDs, never array positions.
2. One file per entity. Two people editing two objects touch two different files.
3. One line per instance. Moving different instances changes different lines, so Git merges them automatically.
4. No central index. Each file stores its own folder path in the resource tree. Adding resources never touches a shared list.
5. Deterministic output. Sorted keys, fixed indentation, LF line endings, final newline, canonical numbers. Saving twice gives identical bytes.
6. No noise. No timestamps, window positions or selection state in tracked files. Editor state lives in `.fennec/`.
7. Versioned format. `fennec.json` carries a format version. Older projects are migrated automatically, with tests for every migration.
8. Validation everywhere. `fennec check` validates a project. It runs in the editor, in a pre-commit hook and in CI.
9. Binary assets. Kept as files. Git LFS is recommended for large ones; Fennec does not require it.
10. Merge driver (v0.2). A custom Git merge driver for Fennec files resolves the rare structural conflicts.

**Team workflow for a game.** The same as any code project in VS Code: one branch per task, commits, a pull request, review, merge. Built-in Git in the editor comes in v0.2.

**Workflow for the engine repository.**

- `main` is protected and always releasable.
- One branch per milestone session: `feat/m3-renderer`, `fix/…`, `docs/…`.
- Conventional Commits for every commit.
- A pull request needs green CI on Windows, macOS and Linux before merge.
- Squash merge, so each PR is one clean commit on `main`.
- Changesets record user-facing changes and build the changelog.

## 6. Runtime determinism, events and replay

Game logic runs in fixed ticks with no hidden sources of randomness, so a recorded session replays to the identical state.

**Determinism rules (enforced by lint and tests).**

- Fixed timestep. Logic runs at a fixed tick rate. Rendering interpolates between ticks and never changes game state.
- Seeded randomness. One seeded generator per game. `Math.random` is banned in runtime code.
- No wall clock in logic. Game time is the tick count. `Date.now` and `performance.now` are banned in logic code.
- Stable order. Instances are processed in creation order. Events run top to bottom, once per tick.
- Data and logic apart. Instance data lives in plain components; systems run in a documented, fixed order (ECS-style).

**Replay.**

- The runtime can record the inputs of every tick into a replay file.
- Replaying feeds the same inputs and produces the same final state hash.
- CI runs golden replays headless. A changed hash fails the build, so gameplay regressions are caught.
- Scope for v0.1: identical replays on the same build and platform. Cross-browser identity is a later goal, because JavaScript math functions such as `Math.sin` may differ slightly between engines.

**Events model.**

- An event sheet is a list of events. An event is a set of conditions plus a list of actions.
- Conditions pick instances. Actions apply only to picked instances (Fusion-style picking).
- One model, two views: a visual editor and a readable text syntax. Both read and write the same file.
- The text syntax is the seed of a future scripting language. Its grammar is defined by an ADR in M4.
- Pipeline: event file → parser → validated syntax tree → compiler → TypeScript module → bundled with the runtime.
- Behaviors (8-direction, platform) are composable: one object can carry several.

**Variables.** Named and typed: number, string, boolean. Scopes: global, scene, object.

## 7. Milestone system and roadmap

Work is split into sessions, milestones and releases; a milestone counts only once David has run its acceptance test.

1. **Session.** One focused work session by an agent on one branch. It produces several commits and usually one pull request.
2. **Milestone (M0, M1, …).** A feature set that works, is tested and can be demonstrated. It may take several sessions. It ends with an acceptance test that David runs himself.
3. **Release (v0.1.0, …).** A group of milestones, tagged and published with a changelog. Versions stay 0.x, following semantic versioning, until the format and APIs are stable.

**Milestone lifecycle.** Not started → In progress → In review (David tests) → Done. GitHub Milestones mirror the same IDs.

**Every milestone spec in `ROADMAP.md` lists:** goal, scope, out of scope, ADRs to write, acceptance test, and dependencies on earlier milestones.

&#91;embedded content: Roadmap · 3 releases and later work, gates between them\]

The v0.1 gate is fixed; the v0.2 and v0.3 gates are proposals to confirm before those releases start.

## 8. Release v0.1 — "First solo jam"

v0.1.0 is the MVP: 13 milestones, M0 to M12, ending with a no-code platformer exported to the web and to the three desktop OSes.

| ID | Milestone | Scope | David's acceptance test | Status |
| --- | --- | --- | --- | --- |
| M0 | Foundations | Monorepo, tooling, CI matrix, agent files, docs skeleton | CI is green on Windows, macOS and Linux | Not started |
| M1 | Project format v1 | Schemas, deterministic serializer, migrations, `fennec check` | Load then save a sample project: byte-identical files | Not started |
| M2 | Game loop | Fixed timestep, seeded random, input, headless mode | A headless simulation gives the same state hash twice | Not started |
| M3 | 2D rendering | Renderer interface, WebGPU with WebGL2 fallback, Active and Backdrop objects, smooth or pixel-perfect filtering | An animated sprite shows under both WebGPU and WebGL2 | Not started |
| M4 | Events and compiler | Event model, text syntax ADR, parser, compiler to TypeScript, picking | A text event sheet compiles and runs | Not started |
| M5 | Counter, Text, variables | Built-in objects, typed variables and scopes | A score goes up on screen when a coin is collected | Not started |
| M6 | Behaviors and collisions | 8-direction, platform, collision detection | A character runs and jumps across platforms | Not started |
| M7 | Record and replay | Input recording, replay files, golden replay tests in CI | A replay reaches the same final state hash | Not started |
| M8 | Editor shell | SolidJS app, project open and save, asset import, Tauri wrapper | The same project opens in the browser and in the desktop app | Not started |
| M9 | Scene editor | Place, move, resize, configure instances; layers | Build a level visually and save it | Not started |
| M10 | Minimal event editor | Visual editing of conditions and actions, synced with the text file | Make a small game without writing code | Not started |
| M11 | One-click preview | Run from the editor, hot reload | A change shows in under one second | Not started |
| M12 | Export | Web build, desktop build for Windows, macOS, Linux | The exported game runs on all three OSes | Not started |

**Out of scope for v0.1, on purpose.** Sound, autotiles, built-in Git, merge driver, particles, transitions, 3D, mobile export, third-party plugins, AI assistant.

**Release gate for v0.1.0.**

- [ ] All 13 milestones are Done and accepted by David.
- [ ] A sample platformer lives in `examples/` and is covered by golden replays.
- [ ] The getting-started guide takes a new user from zero to an exported game.
- [ ] Changelog generated, tag `v0.1.0` pushed, builds attached to the GitHub release.

## 9. AI-driven repository setup

The repository explains itself to humans and to agents: one source of truth per topic, written once, referenced everywhere. All of it is created in M0.

**Agent context files.**

| File | Purpose | Committed |
| --- | --- | --- |
| `AGENTS.md` | Source of truth for every agent: commands, architecture map, rules, workflow | Yes |
| `CLAUDE.md` | Imports `AGENTS.md`, adds Claude Code specifics only | Yes |
| `CLAUDE.local.md` | David's personal notes for Claude | No |
| `.github/copilot-instructions.md` | Short pointer to `AGENTS.md` for Copilot | Yes |
| `.mcp.json` | Shared MCP servers: Playwright (drive the editor in tests), GitHub | Yes |
| `.claude/settings.json` | Team permissions and hook declarations | Yes |
| `.claude/settings.local.json` | Personal overrides | No |
| `.claude/rules/` | `code-style.md`, `testing.md`, `api-conventions.md`, `determinism.md`, `file-format.md` | Yes |
| `.claude/agents/` | `code-reviewer`, `security-auditor`, `test-writer`, `docs-keeper`, `perf-auditor` | Yes |
| `.claude/hooks/` | Shell scripts called by hooks declared in `settings.json` (for example `validate-bash.sh`, `format-on-write.sh`) | Yes |
| Skills folder | `new-milestone`, `new-adr`, `add-builtin-object`, `release`, `deploy`. One canonical copy shared by agents; per-agent paths checked in M0 | Yes |
| `.claude/worktrees/` | Parallel agent work trees | No |

Note: hooks are declared in `settings.json` and run scripts. They are not Markdown files.

**Human and agent documentation.**

| File | Content |
| --- | --- |
| `README.md` | Pitch, quick start, links |
| `PRODUCT.md` | Vision, users, pillars, non-goals |
| `DESIGN.md` | Editor UX principles, visual identity, the fox icon |
| `ARCHITECTURE.md` | Package map, data flow, boundaries |
| `ROADMAP.md` | Releases, milestones, acceptance tests |
| `docs/adr/` | One numbered file per architecture decision |
| `docs/` site | User guide, API reference, contributor guide (VitePress) |
| `llms.txt` | Docs index for AI agents |
| `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `CHANGELOG.md` | Standard open-source files |

**CI pipeline (GitHub Actions, every pull request, Windows + macOS + Linux).**

1. Install with a frozen lockfile.
2. Lint and format check (Biome).
3. Type check (TypeScript strict).
4. Unit and integration tests (Vitest), with a coverage threshold.
5. Golden replay tests (headless runtime).
6. Build all packages, with a bundle size budget for the runtime.
7. End-to-end tests of the editor and exported games (Playwright).
8. Release workflow only: desktop builds (Tauri), docs deploy, GitHub release.

**Containers.** The engine and editor need no Docker. An optional Dev Container gives contributors a reproducible environment. Docker may host the docs site later.

**Definition of done for every session.** Tests added or updated, CI green, docs and ADRs updated, no new lint warnings, Conventional Commit messages.

## 10. Decision log

Twenty-nine decisions are recorded so far, all taken on 2026-11-29. Each becomes an ADR in `docs/adr/` during M0. "Decided" means David chose it explicitly. "Proposed" means it was suggested and not objected to; it can still change in its ADR.

| # | Decision | Status | Rationale |
| --- | --- | --- | --- |
| D01 | Name: Fennec, fox icon | Decided | Small, fast, agile; memorable |
| D02 | License: MIT | Decided | Maximum adoption, open to contributions |
| D03 | English for code, docs, commits | Decided | Open-source reach |
| D04 | Repository on GitHub under ThFoxY | Decided | Existing account |
| D05 | Fully independent of Clickteam: no .mfa import, no branding | Decided | Legal safety, own identity |
| D06 | Primary use case: game jams, beginners to experienced | Decided | Main differentiator |
| D07 | Collaboration through standard Git (branch, PR, merge); no real-time | Decided | Fits every dev workflow; far less complexity |
| D08 | Merge-friendly text project format | Decided | Conflict-free team work |
| D09 | Deterministic runtime with record and replay | Decided | Reproducible bugs, regression tests |
| D10 | Web stack: TypeScript strict | Decided | Known stack, runs everywhere |
| D11 | Editor UI: SolidJS | Decided | Fine-grained reactivity, small and fast |
| D12 | Desktop: Tauri 2 | Decided | Small binaries, all desktop OSes |
| D13 | Rendering: WebGPU with WebGL2 fallback, PixiJS v8 behind a Fennec renderer interface | Decided | Modern GPU APIs, swappable backend |
| D14 | Events compiled to TypeScript; native compilation later | Decided | Speed and debuggability |
| D15 | Fusion-style implicit picking, top-to-bottom execution | Decided | Proven, easy to learn |
| D16 | Own readable event text syntax, seed of a future script language | Decided | Readable diffs, path to scripting |
| D17 | No textual scripting language in v0.1 | Decided | Scope control |
| D18 | Built-in objects are plugins from v1 | Decided | Same API for core and community |
| D19 | 2D first; 3D planned in the architecture | Decided | Scope control, future-proof |
| D20 | Export targets for v0.1: web, Windows, macOS, Linux | Decided | Jam platforms |
| D21 | Autotiles in v0.2; AI assistant through MCP at the very end | Decided | Scope control |
| D22 | Tooling: pnpm, Vite, Biome, Vitest, Playwright, Valibot, Changesets, Lefthook, VitePress, GitHub Actions | Proposed | Fast, few dependencies, standard |
| D23 | Desktop export uses a prebuilt Fennec player that loads the game bundle | Decided | Zero dependencies to play; no Rust toolchain for users |
| D24 | npm scope: @fennec-wge/\* (Fennec Web-based Game Engine) | Decided | Avoids name clashes on npm |
| D25 | Browser support: latest two versions of Chrome, Edge, Firefox, Safari; direct folder access on Chromium, zip import and export or the desktop app elsewhere | Decided | File System Access API is Chromium-only |
| D26 | Event editor: list view, conditions left, actions right | Decided | Maps directly to the text syntax |
| D27 | Texture filtering: a project-wide default (smooth or pixel-perfect), overridable per asset | Decided | Supports pixel art and smooth art in one project |
| D28 | Aseprite import: v0.2 or later | Decided | Scope control |
| D29 | No DCO or CLA sign-off for contributions | Decided | Lower barrier to contribute |

## 11. Open questions

No question is open. Q1 to Q7 were answered on 2026-11-29 and recorded as D23 to D29 in the decision log. New questions found during M0 go here.

- [x] Q1. Desktop export method → D23
- [x] Q2. npm scope → D24
- [x] Q3. Browser support → D25
- [x] Q4. Event editor layout → D26
- [x] Q5. Default visual style → D27
- [x] Q6. Aseprite import → D28
- [x] Q7. Contribution sign-off → D29
