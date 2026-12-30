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
| [M2](#m2-game-loop)                | Game loop                | A headless simulation gives the same state hash twice        | Done        |
| [M3](#m3-2d-rendering)             | 2D rendering             | An animated sprite shows under both WebGPU and WebGL2        | Done        |
| [M4](#m4-events-and-compiler)      | Events and compiler      | A text event sheet compiles and runs                         | Done        |
| [M5](#m5-counter-text-variables)   | Counter, Text, variables | A score goes up on screen when a coin is collected           | Done        |
| [M6](#m6-behaviors-and-collisions) | Behaviors and collisions | A character runs and jumps across platforms                  | Done        |
| [M7](#m7-record-and-replay)        | Record and replay        | A replay reaches the same final state hash                   | Done        |
| [M8](#m8-editor-shell)             | Editor shell             | The same project opens in the browser and in the desktop app | Done        |
| [M9](#m9-scene-editor)             | Scene editor             | Build a level visually and save it                           | Done        |
| [M10](#m10-minimal-event-editor)   | Minimal event editor     | Make a small game without writing code                       | In progress |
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
- **Out of scope:** any engine feature; Tauri apps (M8, M12); Playwright (M3); golden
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
  smooth or pixel-perfect filtering, per project and per asset; images as plain pictures
  or grids (sprite sheets, tilesets), with a settings file beside each; scenes with a
  camera; the screen fitted to the page; a render demo with Playwright end-to-end tests
  in CI (Chromium, Linux).
- **Out of scope:** particles, transitions, 3D; the image import dialog (M8).
- **ADRs:** renderer interface
  ([ADR-0046](docs/adr/0046-renderer-interface.md)); backend selection and fallback
  ([ADR-0047](docs/adr/0047-backend-selection.md)); image settings and texture filtering
  ([ADR-0048](docs/adr/0048-image-settings-files.md)); Active animations
  ([ADR-0049](docs/adr/0049-active-animations.md)); object type plugin API
  ([ADR-0050](docs/adr/0050-object-type-plugin-api.md)); screen fit and scroll keys
  ([ADR-0051](docs/adr/0051-game-screen-fit-and-scroll-keys.md)).
- **Acceptance test:** an animated sprite shows under both WebGPU and WebGL2:
  `pnpm demo:render` shows the demo twice, each view naming the API it uses, with the
  fennec animated and walking with the arrow keys; `pnpm test:e2e` passes.
- **Depends on:** M2.

### M4 Events and compiler

- **Goal:** game logic written as an event sheet runs in the runtime.
- **Scope:** event model (conditions, actions, implicit picking); text syntax and its
  grammar; parser to a validated syntax tree; compiler to a TypeScript module; top-to-bottom
  execution once per tick. Sub-events, `not`, comments and disabled events; literal values.
- **Out of scope:** visual event editor (M10); scripting language; `or` blocks, for-each
  loops and event functions (moved to M5, with expressions).
- **ADRs:** event text syntax grammar
  ([ADR-0052](docs/adr/0052-event-text-syntax.md)); syntax tree and generated code shape
  ([ADR-0053](docs/adr/0053-syntax-tree-and-generated-code.md)); picking semantics
  ([ADR-0054](docs/adr/0054-picking-semantics.md)); conditions and actions in the plugin
  API ([ADR-0055](docs/adr/0055-event-members-plugin-api.md)).
- **Acceptance test:** a text event sheet compiles and runs.
- **Depends on:** M1, M2.

### M5 Counter, Text, variables

- **Goal:** games can keep and show values.
- **Scope:** Counter and Text built-in objects; named, typed variables (number, string,
  boolean) in global, scene and object scopes; expressions in events; `or` blocks, for-each
  loops and event functions (from M4).
- **ADRs:** variable types, scopes and expressions; `or` lines and loops; event functions
  (ADR-0056 to ADR-0060).
- **Acceptance test:** a score goes up on screen when a coin is collected.
- **Depends on:** M3, M4.

### M6 Behaviors and collisions

- **Goal:** ready-made movement that works with zero configuration.
- **Scope:** collision detection; 8-direction and platform behaviors; several behaviors on
  one object.
- **ADRs:** collision detection approach; behavior composition; the built-in behaviors
  (ADR-0061 to ADR-0063).
- **Acceptance test:** a character runs and jumps across platforms.
- **Out of scope:** jump-thru platforms, slopes, a settable collision box, rotation and
  scale, pixel-perfect collisions, moving solids that push, other behaviors.
- **Depends on:** M5.

### M7 Record and replay

- **Goal:** any session can be recorded and replayed exactly; gameplay never changes
  silently.
- **Scope:** input recording per tick; replay file format; replay player; golden replay
  tests run headless in CI (`fennec test`).
- **ADRs:** replay file format; golden replay workflow (ADR-0064, ADR-0065).
- **Acceptance test:** a replay reaches the same final state hash.
- **Depends on:** M6.

### M8 Editor shell

- **Goal:** the editor opens and saves projects in the browser and on the desktop.
- **Scope:** SolidJS app; project open and save (File System Access API on Chromium, zip
  elsewhere, native files in Tauri); asset import, with a preview of the image grid
  ([ADR-0048](docs/adr/0048-image-settings-files.md)); Tauri 2 wrapper; editor end-to-end
  tests (Playwright runs in CI from M3).
- **ADRs:** editor state management
  ([ADR-0066](docs/adr/0066-editor-state-is-the-project-text.md)); file access strategy per
  platform ([ADR-0067](docs/adr/0067-project-storage-per-platform.md)); desktop app
  permissions ([ADR-0068](docs/adr/0068-desktop-app-permissions.md)).
- **Acceptance test:** the same project opens in the browser and in the desktop app:
  `apps/demo/project`, with `pnpm editor:dev` in Chrome or Edge, then `pnpm desktop:dev`.
- **Depends on:** M1.

### M9 Scene editor

- **Goal:** build levels visually.
- **Scope:** place, move, resize and configure instances; layers; undo and redo.
- **Parts:** 1. place, move and remove instances, layers, undo and redo; 2. size and
  variables of an instance, which change the project format; 3. create a project, a scene and
  an object (Q15).
- **ADRs:** [0069](docs/adr/0069-undo-and-redo-keep-earlier-files.md) (undo and redo),
  [0070](docs/adr/0070-scene-editor-draws-with-the-game-renderer.md) (drawing the scene),
  [0071](docs/adr/0071-size-and-variables-per-instance.md) (size and variables of an instance),
  [0072](docs/adr/0072-create-projects-in-memory.md) (creating a project).
- **Acceptance test:** build a level visually and save it.
- **Depends on:** M3, M8.

### M10 Minimal event editor

- **Goal:** make a game without writing code.
- **Scope:** events as a grid, a list or a text; edits stay in sync
  with the text file, both ways; changing, renaming and removing objects and scenes; a Play
  button; changing scene, creating objects, timers and the mouse in events.
- **Parts:** 1. rename and remove objects and scenes, create Text, Counter and ready-made
  objects (Q16); 2. change an object: animations, behaviors and variables, with the variables
  of the scene and of the game; 3. the event editor, with menus, each line also open as text;
  4. a Play button that starts the scene again from its beginning; then the new editor (Q17), in
  its own steps: look and frame, event grid, new project and home page, sections and `xor`,
  preferences; 5. scene changes, object
  creation and timers in events; 6. the mouse in events and in replays.
- **Out of scope:** sounds, gamepads, changing the game while it runs (M11), export (M12).
- **ADRs:** [0073](docs/adr/0073-rename-objects-in-event-sheets.md) (renaming and removing),
  [0074](docs/adr/0074-names-events-take-from-objects.md) (variables and animations in events),
  [0075](docs/adr/0075-event-editor-edits-the-syntax-tree.md) (the event editor),
  [0076](docs/adr/0076-play-in-an-isolated-page.md) (Play),
  [0077](docs/adr/0077-event-editor-grid.md) (the event grid),
  [0083](docs/adr/0083-project-identity.md), [0084](docs/adr/0084-create-projects-in-their-own-folder.md)
  and [0088](docs/adr/0088-scene-styles.md) (new projects),
  [0087](docs/adr/0087-scene-order-and-main-scene.md) (order of scenes),
  [0085](docs/adr/0085-recent-projects.md) and [0086](docs/adr/0086-project-picture.md) (home page),
  [0089](docs/adr/0089-colored-folders.md) (folders of objects); scene changes; object
  creation and timers; the mouse.
- **Acceptance test:** make a small platform game with a score, a "Lost" screen and a "Play
  again" button, without writing code.
- **Depends on:** M4, M8.

### M11 One-click preview

- **Goal:** see changes immediately.
- **Scope:** hot reload of events, objects and scenes in the game that M10's Play button runs.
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
- [x] **Q9. Keys that scroll the page.** Answered in M3: while no other element of the
      page has focus, the browser host stops the arrow keys, Space, Page Up, Page Down,
      Home and End from scrolling the page. Other keys, and focused fields, buttons and
      links, keep their effect in the browser.
- [ ] **Q10. Tick rate as a project option.** The tick rate is 60 per second, fixed
      ([ADR-0041](docs/adr/0041-fixed-tick-rate-and-game-loop.md)). The maintainer wants it
      to become a project option later: it needs a format change and an ADR that
      supersedes ADR-0041.
- [x] **Q11. Desktop window size.** Answered: a setting of the project, by default the largest
      whole multiple of the resolution that fits the screen
      ([ADR-0090](docs/adr/0090-game-window-settings.md)). The desktop player (M12) applies it.
- [ ] **Q12. Checking string values of events.** `fennec check` checks that a value is a
      string, but not that `playAnimation("rnu")` names one of the object's animations,
      nor that `keyHeldByPosition("ArowUp")` is a real key code: the first stops the game
      when it runs, the second is never true. A plugin API for values that depend on the
      object's properties, or on a fixed list such as key codes, would let the check and
      the editor offer them. Found in M4.
- [ ] **Q13. Collisions inside a `for each` loop.** `collidesWith` builds a spatial grid
      of the other object's instances each time it is tested. Inside `for each Bullet`,
      with 300 bullets and 300 enemies, that is 300 grids a tick: about 33 ms on a desktop,
      against 0.3 ms without the loop. Reusing one grid needs to know when positions
      change, for example a counter that moves bump; the same would let the grid of solids
      be kept while no solid moves. Two moving instances that are both solid also see
      each other where they were at the start of the tick. Found in M6.
- [ ] **Q14. The state hash in a live recording.** While a session records, every 60th
      tick computes a state hash in one frame: about 11 ms with 1,000 instances on a
      desktop, most of it in the canonical encoder. That frame may stutter on a slow
      machine. Either the encoder gets faster (one reused buffer, fewer allocations), or a
      live recording keeps only its inputs and `fennec test --update` computes its hashes.
      Found in M7.
- [x] **Q15. Creating a project and its objects.** Answered in part 3 of M9: the editor creates
      projects, scenes, and objects from an image
      ([ADR-0072](docs/adr/0072-create-projects-in-memory.md)).
- [x] **Q16. Changing objects in the editor.** Answered: in M10, parts 1 and 2. No milestone
      said where the editor changes an object (animations of several frames, behaviors,
      variables, Text and Counter objects), nor where it renames or removes a scene or an
      object. Found in M9.
- [x] **Q17. When to build the new editor.** Answered: after part 4 of M10 and before part 5, as a
      step of its own, so that the screens of parts 5 and 6 are made once. The maintainer approved
      mock-ups of every screen; ADRs 0077 to 0094 hold the decisions. The "list view" in the scope
      of M10 becomes the grid of [ADR-0077](docs/adr/0077-event-editor-grid.md).
- [ ] **Q18. Git in the editor.** The new project screen offers a Git repository and its
      publication on GitHub, GitLab or Codeberg. To decide: how the editor runs Git on each
      platform, while [ADR-0068](docs/adr/0068-desktop-app-permissions.md) keeps it out of `.git`;
      how the user signs in; what happens when `.git` is missing.
- [ ] **Q19. Community templates and extensions.** Users should find, install and share templates,
      objects and styles from the editor. To decide: where they are listed, who checks them, how
      some are featured, and what code from someone else may do.
- [ ] **Q20. Styles that object types work in.** [ADR-0088](docs/adr/0088-scene-styles.md) makes each
      type declare them, and `fennec check` refuse an instance in the wrong scene. With one style,
      2D, nothing can be wrong: to add with the second style.
