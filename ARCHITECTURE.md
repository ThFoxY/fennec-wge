# Architecture

Fennec is a TypeScript monorepo in four layers. Each layer may only import from the layers
below it, and CI checks that boundary (`pnpm check:layers`,
[ADR-0033](docs/adr/0033-layer-boundary-enforcement.md)).

## Layers

```mermaid
flowchart TB
  subgraph Authoring
    editor["Editor<br/>SolidJS web app"]
    desktop["Desktop shell<br/>Tauri 2"]
    cli["CLI<br/>fennec check, build, test"]
  end
  subgraph Project
    format["format<br/>schemas, serializer, migrations"]
    compiler["compiler<br/>event text to TypeScript"]
    game[("Game project<br/>plain text files in Git")]
  end
  subgraph Runtime
    runtime["runtime core<br/>tick loop, ECS, input, replay"]
    plugins["plugins-core<br/>built-in objects and behaviors"]
    renderer["renderer<br/>interface + PixiJS v8"]
  end
  subgraph Output
    web["Web build"]
    player["Desktop player"]
    replays["Replay files"]
  end
  Authoring -->|depends on| Project
  Project -->|depends on| Runtime
  Runtime -->|bundled into| Output
```

The **game project** is the shared contract: the editor and the CLI write it, the compiler
and the runtime read it.

| Layer                | Packages                                                         | May depend on                                      |
| -------------------- | ---------------------------------------------------------------- | -------------------------------------------------- |
| Authoring            | `apps/editor`, `apps/desktop`, `packages/cli`                    | Authoring, Project, Runtime                        |
| Project              | `packages/format`, `packages/compiler`                           | Project, Runtime                                   |
| Runtime              | `packages/runtime`, `packages/renderer`, `packages/plugins-core` | Runtime                                            |
| Output               | `apps/player`                                                    | Runtime                                            |
| Support (tests only) | `packages/test-utils`                                            | Project, Runtime; only ever a dev dependency       |
| Tooling              | `apps/docs`, `apps/demo`                                         | Authoring, Project, Runtime; nothing depends on it |

Packages in the same layer may depend on each other, without cycles. The layer of every
package is declared in `scripts/check-layers.ts`.

## Packages

| Package                    | Purpose                                                                                     | Starts in |
| -------------------------- | ------------------------------------------------------------------------------------------- | --------- |
| `@fennec-wge/format`       | Schemas (Valibot), deterministic serializer, versioned migrations                           | M1        |
| `@fennec-wge/compiler`     | Event sheet → parser → checked syntax tree → TypeScript or JavaScript module; formatting of event sheets  | M4        |
| `@fennec-wge/runtime`      | Fixed-timestep loop, seeded random, ECS-style data, input, record and replay, headless mode | M2        |
| `@fennec-wge/renderer`     | Fennec renderer interface; PixiJS v8 backend (WebGPU, WebGL2 fallback)                      | M3        |
| `@fennec-wge/plugins-core` | Built-in objects and behaviors, on the public plugin API                                    | M3        |
| `@fennec-wge/cli`          | `fennec check`, `fennec format`, `fennec test` (M7); later `fennec build`                   | M1        |
| `@fennec-wge/test-utils`   | Shared fixtures and replay helpers                                                          | M1        |
| `apps/editor`              | SolidJS editor: scene editor, event editor, preview                                         | M8        |
| `apps/desktop`             | Tauri 2 shell around the editor                                                             | M8        |
| `apps/player`              | Prebuilt desktop player for exported games                                                  | M12       |
| `apps/docs`                | VitePress site; content in `docs/`                                                          | M0        |
| `apps/demo`                | Render demo and its end-to-end tests (Playwright): one game, drawn with WebGPU and WebGL2   | M3        |

## Data flow

```mermaid
flowchart LR
  user(["Jammer"]) --> editor["Editor / CLI"]
  editor -->|writes| files[("Project files<br/>.json, .jsonl, .events")]
  files -->|read by| format["format<br/>validate + migrate"]
  files -->|.events| compiler["compiler"]
  compiler -->|TypeScript module| bundle["Game bundle"]
  format --> bundle
  runtime["runtime + plugins + renderer"] --> bundle
  bundle --> web["Web build"]
  bundle --> player["Desktop player"]
  bundle -->|headless| replay["Golden replays in CI"]
```

## Determinism

Game logic runs in fixed ticks with no hidden sources of randomness, so a recorded session
replays to the identical state ([ADR-0009](docs/adr/0009-deterministic-runtime-with-replay.md)).

- **Fixed timestep.** Logic runs at 60 ticks per second. Rendering interpolates between
  ticks and never changes game state
  ([ADR-0041](docs/adr/0041-fixed-tick-rate-and-game-loop.md)).
- **Seeded randomness.** One seeded generator per game, xoshiro128\*\*
  ([ADR-0042](docs/adr/0042-xoshiro128-random-generator.md)).
- **No wall clock in logic.** Game time is the tick count.
- **Stable order.** Instances are processed in creation order. Events run top to bottom,
  once per tick.
- **Data and logic apart.** Instance data lives in plain components; systems run in the
  order the game declares them
  ([ADR-0044](docs/adr/0044-ecs-storage-and-system-order.md)).
- **Recorded input.** Input reaches logic only as ordered events, given to each tick
  ([ADR-0045](docs/adr/0045-input-model.md)).
- **State hash.** A SHA-256 hash of the whole state checks that two runs match
  ([ADR-0043](docs/adr/0043-state-hash.md)).

Each tick, the runtime updates input, runs the systems in order, then counts the tick.
`runHeadless` runs ticks as fast as possible with no screen (tests, replays); the browser
host in `packages/runtime/src/host/` turns animation frames into ticks. See the
[runtime reference](docs/reference/runtime.md).

Logic code lives in `packages/runtime/src` and `packages/plugins-core/src`.
`pnpm check:determinism` bans `Math.random`, `Date.now`, `performance.now`, timers and
similar APIs there. Only `packages/runtime/src/host/`, which drives frames from the real
clock, may use them. See [.claude/rules/determinism.md](.claude/rules/determinism.md).

## Rendering

`@fennec-wge/renderer` reads the game state and never writes it
([ADR-0046](docs/adr/0046-renderer-interface.md)). After each tick, the browser host calls
`capture()`; each frame, `draw(alpha)` builds a plain frame between the last two states
(background, then sprites by layer and creation order) and gives it to a backend. The
PixiJS backend, in the separate `@fennec-wge/renderer/pixi` entry, uses WebGPU or WebGL2
([ADR-0047](docs/adr/0047-backend-selection.md)). The screen keeps the game's resolution,
fitted with bars, at whole pixel scales for pixel art
([ADR-0051](docs/adr/0051-game-screen-fit-and-scroll-keys.md)).

Built-in objects are object types in `@fennec-wge/plugins-core`, given to `createGame`
([ADR-0050](docs/adr/0050-object-type-plugin-api.md)). Each type parses its properties
(also for `fennec check`), creates the components of its instances, and may add systems:
the Active's animation runs in logic, so it replays
([ADR-0049](docs/adr/0049-active-animations.md)). Images and their settings files
([ADR-0048](docs/adr/0048-image-settings-files.md)) are part of the project. See the
[renderer reference](docs/reference/renderer.md).

## Game project format

A game project is a folder of plain text files, designed so that two people editing
different things never conflict ([ADR-0008](docs/adr/0008-merge-friendly-text-format.md)).
The layout, IDs, canonical form, versions and CLI are set by ADRs
[0036](docs/adr/0036-project-layout-and-file-naming.md) to
[0040](docs/adr/0040-cli-check-and-format.md); the full reference is
[docs/reference/project-format.md](docs/reference/project-format.md).

```
my-game/
  fennec.json              project manifest: name, format version, settings
  objects/
    player.object.json     one file per object definition
  scenes/
    level-1/
      scene.json           scene settings and layers
      instances.jsonl      one instance per line, sorted by ID
      level-1.events       event sheet in Fennec event syntax
  assets/
    sprites/hero.png       an image
    sprites/hero.png.json  its settings: plain image or grid, filtering
  .gitattributes           generated by Fennec
  .gitignore               generated by Fennec
  .fennec/                 local cache and editor state, never committed
```

`@fennec-wge/format` never touches the disk: it loads and saves a map of relative paths to
text, so the same code runs in the CLI, the browser editor and the desktop app. Loading
parses with a strict JSON parser (line and column for every error), migrates older
versions, validates with Valibot, then checks IDs, names and references. Saving writes
canonical text. `fennec check` and `fennec format` ([docs/reference/cli.md](docs/reference/cli.md))
are thin wrappers that read and write the folder.

See [.claude/rules/file-format.md](.claude/rules/file-format.md) for the merge-safety rules.

## Workspace conventions

- Every package exports its TypeScript sources under the `@fennec-wge/source` condition and
  its built files to everyone else, so tests and type checks never need a build
  ([ADR-0032](docs/adr/0032-workspace-package-conventions.md)).
- Repository scripts are TypeScript run directly by Node.js, with no dependencies
  ([ADR-0034](docs/adr/0034-cross-platform-repository-scripts.md)).
- The runtime, the renderer and the core plugins have gzip size budgets, checked by
  `pnpm check:size` (`size-budget.json`). PixiJS is not counted: it is a dependency.

## Repository layout

```
fennec-wge/
  apps/
    editor/            SolidJS editor (web), from M8
    desktop/           Tauri shell around the editor, from M8
    player/            Desktop player for exported games, from M12
    docs/              VitePress configuration; content in docs/
    demo/              Render demo and end-to-end tests, from M3
  packages/
    format/  compiler/  runtime/  renderer/  plugins-core/  cli/  test-utils/
  examples/
    platformer/        Reference game, covered by golden replays (v0.1 gate)
  docs/                Site content: guide, contributing, ADRs (docs/adr/)
  scripts/             Repository checks (layers, determinism, skills, size, commits)
  .agents/skills/      Canonical agent skills
  .claude/             Claude Code settings, rules, subagents, hooks, mirrored skills
  .github/             Workflows, templates, Copilot instructions
```
