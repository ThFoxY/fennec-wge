# Roadmap

Work is split into **sessions**, **milestones** and **releases**. A milestone counts only
once the maintainer has run its acceptance test.

1. **Session.** One focused work session by an agent on one branch. It produces several
   commits and usually one pull request.
2. **Milestone (M0, M1, …).** A feature set that works, is tested and can be demonstrated.
   It may take several sessions. It ends with an acceptance test that the maintainer runs.
3. **Release (v0.1.0, …).** A group of milestones, tagged and published with a changelog.
   Versions stay 0.x, following semantic versioning, until the format and APIs are stable.

**Milestone lifecycle:** Not started → In progress → In review (maintainer tests) → Done.
GitHub Milestones use the same IDs. Every milestone spec below lists its goal, scope, out of
scope, ADRs to write, acceptance test and dependencies. Use the `new-milestone` agent skill
to start one.

## Releases

```mermaid
flowchart LR
  v01["v0.1 First solo jam<br/>M0–M12"] -->|"Gate: no-code platformer<br/>exported to web + 3 OSes"| v02["v0.2 Team jam<br/>Git merge driver, Git panel,<br/>visual scene diff, autotiles"]
  v02 -->|"Gate: a team jam game<br/>merged with no manual fix"| v03["v0.3 Jam toolkit<br/>sound and music, particles,<br/>transitions, save and load,<br/>gamepad, picking debugger"]
  v03 -->|"Gate: a full jam game<br/>built with built-ins only"| later["Later<br/>3D renderer, AI assistant via MCP,<br/>native export, mobile export"]
```

The v0.1 gate is fixed. The v0.2 and v0.3 gates are proposals, to confirm before those
releases start.

## v0.1 "First solo jam"

v0.1.0 is the MVP: 13 milestones, ending with a no-code platformer exported to the web and
to the three desktop OSes.

| ID                                 | Milestone                | Acceptance test                                              | Status      |
| ---------------------------------- | ------------------------ | ------------------------------------------------------------ | ----------- |
| [M0](#m0-foundations)              | Foundations              | CI is green on Windows, macOS and Linux                      | Done        |
| [M1](#m1-project-format-v1)        | Project format v1        | Load then save a sample project: byte-identical files        | Done        |
| [M2](#m2-game-loop)                | Game loop                | A headless simulation gives the same state hash twice        | In review   |
| [M3](#m3-2d-rendering)             | 2D rendering             | An animated sprite shows under both WebGPU and WebGL2        | Not started |
| [M4](#m4-events-and-compiler)      | Events and compiler      | A text event sheet compiles and runs                         | Not started |
| [M5](#m5-counter-text-variables)   | Counter, Text, variables | A score goes up on screen when a coin is collected           | Not started |
| [M6](#m6-behaviors-and-collisions) | Behaviors and collisions | A character runs and jumps across platforms                  | Not started |
| [M7](#m7-record-and-replay)        | Record and replay        | A replay reaches the same final state hash                   | Not started |
| [M8](#m8-editor-shell)             | Editor shell             | The same project opens in the browser and in the desktop app | Not started |
| [M9](#m9-scene-editor)             | Scene editor             | Build a level visually and save it                           | Not started |
| [M10](#m10-minimal-event-editor)   | Minimal event editor     | Make a small game without writing code                       | Not started |
| [M11](#m11-one-click-preview)      | One-click preview        | A change shows in under one second                           | Not started |
| [M12](#m12-export)                 | Export                   | The exported game runs on all three OSes                     | Not started |

**Out of scope for v0.1, on purpose:** sound, autotiles, built-in Git, merge driver,
particles, transitions, 3D, mobile export, third-party plugins, AI assistant.

### Release gate for v0.1.0

- [ ] All 13 milestones are Done and accepted by the maintainer.
- [ ] A sample platformer lives in `examples/` and is covered by golden replays.
- [ ] The getting-started guide takes a new user from zero to an exported game.
- [ ] Changelog generated, tag `v0.1.0` pushed, builds attached to the GitHub release.

---

### M0 Foundations

- **Goal:** a repository that explains itself to humans and agents, with tooling and CI
  that prove cross-OS support before any engine code exists.
- **Scope:** pnpm monorepo with the seven packages as stubs; TypeScript, Biome, Vitest,
  Changesets, Lefthook; repository checks (layers, determinism, skills sync, size budget,
  commit messages); CI on Windows, macOS and Linux; docs site skeleton (VitePress) deployed
  to GitHub Pages; agent files (AGENTS.md, CLAUDE.md, Copilot instructions, rules, subagents,
  skills, hooks, MCP servers); open-source files; ADRs for D01 to D29.
- **Out of scope:** any engine feature; Tauri apps (M8, M12); Playwright (M8); golden
  replays (M7); release automation (M12).
- **ADRs:** 0001 to 0029 (from the project brief), 0030 Node.js policy, 0031 agent skills
  location, 0032 workspace package conventions, 0033 layer enforcement, 0034 cross-platform
  scripts, 0035 no npm publishing.
- **Acceptance test:** on a pull request, the CI workflow is green on Windows, macOS and
  Linux. Locally, `pnpm install && pnpm verify` passes on the maintainer's machine.
- **Depends on:** nothing.

### M1 Project format v1

- **Goal:** a Fennec game project can be validated, loaded and saved with byte-identical
  output.
- **Scope:** Valibot schemas for `fennec.json`, objects, scenes and instances; deterministic
  serializer (sorted keys, fixed indentation, LF, final newline, canonical numbers);
  `.jsonl` instances sorted by ID; stable random IDs; format version and migration framework
  with tests; `fennec check` in the CLI; generated `.gitignore` and `.gitattributes`;
  test fixtures in `test-utils`.
- **Out of scope:** event sheet contents (M4), editor (M8), merge driver (v0.2).
- **ADRs:** 0036 project layout and file naming; 0037 ID format; 0038 canonical
  serialization; 0039 format versioning and migrations; 0040 `fennec check` and
  `fennec format`.
- **Acceptance test:** load then save a sample project: every file is byte-identical.
  `fennec check` reports a clear error on a broken file.
- **Depends on:** M0.

### M2 Game loop

- **Goal:** a deterministic, headless simulation.
- **Scope:** fixed-timestep loop with a host driver (`runtime/src/host`); seeded random
  generator; ECS-style components and systems in a fixed order; input abstraction
  (keyboard first); state hashing; headless mode for Node.js.
- **Out of scope:** rendering (M3), events (M4), replay files (M7).
- **ADRs:** 0041 tick rate and loop design; 0042 random generator algorithm; 0043 state
  hash algorithm; 0044 ECS storage and system order; 0045 input model.
- **Acceptance test:** a headless simulation run twice with the same seed and inputs gives
  the same state hash: `pnpm demo:headless`.
- **Depends on:** M0.

### M3 2D rendering

- **Goal:** draw the game state on screen with modern GPU APIs.
- **Scope:** Fennec renderer interface; PixiJS v8 backend with WebGPU and WebGL2 fallback;
  interpolation between ticks; Active (animated sprite) and Backdrop objects as plugins;
  smooth or pixel-perfect filtering, per project and per asset.
- **Out of scope:** particles, transitions, 3D.
- **ADRs:** renderer interface; asset loading and texture filtering; backend selection
  and fallback.
- **Acceptance test:** an animated sprite shows under both WebGPU and WebGL2.
- **Depends on:** M2.

### M4 Events and compiler

- **Goal:** game logic written as an event sheet runs in the runtime.
- **Scope:** event model (conditions, actions, implicit picking); text syntax and its
  grammar; parser to a validated syntax tree; compiler to a TypeScript module; top-to-bottom
  execution once per tick.
- **Out of scope:** visual event editor (M10); scripting language.
- **ADRs:** event text syntax grammar; syntax tree and generated code shape; picking
  semantics.
- **Acceptance test:** a text event sheet compiles and runs.
- **Depends on:** M1, M2.

### M5 Counter, Text, variables

- **Goal:** games can keep and show values.
- **Scope:** Counter and Text built-in objects; named, typed variables (number, string,
  boolean) in global, scene and object scopes; expressions in events.
- **ADRs:** variable types, scopes and expressions.
- **Acceptance test:** a score goes up on screen when a coin is collected.
- **Depends on:** M3, M4.

### M6 Behaviors and collisions

- **Goal:** ready-made movement that works with zero configuration.
- **Scope:** collision detection; 8-direction and platform behaviors; several behaviors on
  one object.
- **ADRs:** collision detection approach; behavior composition.
- **Acceptance test:** a character runs and jumps across platforms.
- **Depends on:** M5.

### M7 Record and replay

- **Goal:** any session can be recorded and replayed exactly; gameplay never changes
  silently.
- **Scope:** input recording per tick; replay file format; replay player; golden replay
  tests run headless in CI (`fennec test`).
- **ADRs:** replay file format; golden replay workflow.
- **Acceptance test:** a replay reaches the same final state hash.
- **Depends on:** M6.

### M8 Editor shell

- **Goal:** the editor opens and saves projects in the browser and on the desktop.
- **Scope:** SolidJS app; project open and save (File System Access API on Chromium, zip
  elsewhere, native files in Tauri); asset import; Tauri 2 wrapper; Playwright end-to-end
  tests in CI.
- **ADRs:** editor state management; file access strategy per platform.
- **Acceptance test:** the same project opens in the browser and in the desktop app.
- **Depends on:** M1.

### M9 Scene editor

- **Goal:** build levels visually.
- **Scope:** place, move, resize and configure instances; layers; undo and redo.
- **ADRs:** undo and redo model.
- **Acceptance test:** build a level visually and save it.
- **Depends on:** M3, M8.

### M10 Minimal event editor

- **Goal:** make a game without writing code.
- **Scope:** list view, conditions on the left, actions on the right; edits stay in sync
  with the text file, both ways.
- **ADRs:** round-trip between the visual editor and the text syntax.
- **Acceptance test:** make a small game without writing code.
- **Depends on:** M4, M8.

### M11 One-click preview

- **Goal:** see changes immediately.
- **Scope:** run the game from the editor; hot reload of events, objects and scenes.
- **ADRs:** preview and hot reload protocol.
- **Acceptance test:** a change shows in under one second.
- **Depends on:** M9, M10.

### M12 Export

- **Goal:** ship the game everywhere for free.
- **Scope:** web build (static files, any host); prebuilt desktop player for Windows, macOS
  and Linux that loads the game bundle; release workflow.
- **ADRs:** game bundle format; player distribution and signing.
- **Acceptance test:** the exported game runs on all three OSes.
- **Depends on:** M6, M11.

## Open questions

New questions found while building go here, then become ADRs once answered.

- [x] **Q8. npm publishing.** Answered: packages are not published to npm and stay
      `private` ([ADR-0035](docs/adr/0035-no-npm-publishing.md)).
- [ ] **Q9. Keys that scroll the page.** The arrow keys and Space also scroll the web page
      around a game, for example on a game jam site that embeds it. Should the browser host
      stop that (`preventDefault`) while the game has focus, and for which keys? To decide
      in M3 or M8.
- [ ] **Q10. Tick rate as a project option.** The tick rate is 60 per second, fixed
      ([ADR-0041](docs/adr/0041-fixed-tick-rate-and-game-loop.md)). The maintainer wants it
      to become a project option later: it needs a format change and an ADR that
      supersedes ADR-0041.
