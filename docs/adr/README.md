# Architecture decision records

Each file records one decision: its context, the decision and its consequences.
Decisions D01 to D29 come from the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md);
later ones were taken while building Fennec.

- **Accepted**: decided by the maintainer.
- **Proposed**: suggested and not objected to; it can still change.
- **Superseded**: replaced by a later ADR, linked from the file.

An accepted ADR is never rewritten. To change a decision, write a new ADR that supersedes it.
Use [the template](template.md), or the `new-adr` agent skill.

| ADR                                                 | Decision                                                                                               | Status   |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------- |
| [0001](0001-name-and-icon.md)                       | Name the engine Fennec, with a fennec fox icon                                                         | Accepted |
| [0002](0002-mit-license.md)                         | License the project under MIT                                                                          | Accepted |
| [0003](0003-english-everywhere.md)                  | Use English for code, docs, commits and issues                                                         | Accepted |
| [0004](0004-github-repository.md)                   | Host the repository on GitHub under ThFoxY                                                             | Accepted |
| [0005](0005-independence-from-clickteam.md)         | Stay fully independent of Clickteam                                                                    | Accepted |
| [0006](0006-game-jams-as-primary-use-case.md)       | Target game jams, from beginners to experienced developers                                             | Accepted |
| [0007](0007-collaboration-through-git.md)           | Collaborate through standard Git, with no real-time editing                                            | Accepted |
| [0008](0008-merge-friendly-text-format.md)          | Use a merge-friendly text project format                                                               | Accepted |
| [0009](0009-deterministic-runtime-with-replay.md)   | Make the runtime deterministic, with record and replay                                                 | Accepted |
| [0010](0010-typescript-strict.md)                   | Write everything in strict TypeScript                                                                  | Accepted |
| [0011](0011-solidjs-for-the-editor.md)              | Build the editor UI with SolidJS                                                                       | Accepted |
| [0012](0012-tauri-for-desktop.md)                   | Use Tauri 2 for the desktop app                                                                        | Accepted |
| [0013](0013-renderer-interface-with-pixijs.md)      | Render with PixiJS v8 behind a Fennec renderer interface                                               | Accepted |
| [0014](0014-events-compiled-to-typescript.md)       | Compile events to TypeScript                                                                           | Accepted |
| [0015](0015-implicit-picking-top-to-bottom.md)      | Use implicit picking and top-to-bottom execution                                                       | Accepted |
| [0016](0016-own-event-text-syntax.md)               | Define Fennec's own readable event text syntax                                                         | Accepted |
| [0017](0017-no-scripting-language-in-v0-1.md)       | Ship no textual scripting language in v0.1                                                             | Accepted |
| [0018](0018-built-in-objects-are-plugins.md)        | Implement built-in objects as plugins                                                                  | Accepted |
| [0019](0019-2d-first-3d-ready.md)                   | Build 2D first, keep the architecture ready for 3D                                                     | Accepted |
| [0020](0020-v0-1-export-targets.md)                 | Export to web, Windows, macOS and Linux in v0.1                                                        | Accepted |
| [0021](0021-autotiles-and-ai-assistant-timing.md)   | Schedule autotiles in v0.2 and the AI assistant at the end                                             | Accepted |
| [0022](0022-tooling.md)                             | Use pnpm, Vite, Biome, Vitest, Playwright, Valibot, Changesets, Lefthook, VitePress and GitHub Actions | Accepted |
| [0023](0023-desktop-export-with-prebuilt-player.md) | Export desktop games with a prebuilt Fennec player                                                     | Accepted |
| [0024](0024-npm-scope.md)                           | Publish under the npm scope @fennec-wge                                                                | Accepted |
| [0025](0025-browser-support.md)                     | Support the latest two versions of major browsers                                                      | Accepted |
| [0026](0026-event-editor-list-layout.md)            | Lay out the event editor as a list, conditions left, actions right                                     | Superseded by [0077](0077-event-editor-grid.md) |
| [0027](0027-texture-filtering.md)                   | Set texture filtering per project, overridable per asset                                               | Accepted |
| [0028](0028-aseprite-import-later.md)               | Import Aseprite files in v0.2 or later                                                                 | Accepted |
| [0029](0029-no-dco-or-cla.md)                       | Require no DCO or CLA sign-off                                                                         | Accepted |
| [0030](0030-node-version-policy.md)                 | Target the active Node.js LTS, support the previous LTS                                                | Accepted |
| [0031](0031-agent-skills-location.md)               | Keep agent skills in .agents/skills, mirrored to .claude/skills                                        | Accepted |
| [0032](0032-workspace-package-conventions.md)       | Export TypeScript sources to the workspace, built files to consumers                                   | Accepted |
| [0033](0033-layer-boundary-enforcement.md)          | Enforce layer boundaries with a repository script                                                      | Accepted |
| [0034](0034-cross-platform-repository-scripts.md)   | Write repository scripts and agent hooks in TypeScript, not shell                                      | Accepted |
| [0035](0035-no-npm-publishing.md)                   | Do not publish packages to npm                                                                         | Accepted |
| [0036](0036-project-layout-and-file-naming.md)      | Store a project as one file per entity, named after the entity                                         | Accepted |
| [0037](0037-id-format.md)                           | Use random 12-character base-36 IDs                                                                    | Accepted |
| [0038](0038-canonical-serialization.md)             | Serialize project files in one canonical form                                                          | Accepted |
| [0039](0039-format-versioning-and-migrations.md)    | Version the project format with an integer and step-by-step migrations                                 | Accepted |
| [0040](0040-cli-check-and-format.md)                | Provide fennec check and fennec format, with stable exit codes                                         | Accepted |
| [0041](0041-fixed-tick-rate-and-game-loop.md)       | Run game logic at a fixed 60 ticks per second                                                          | Accepted |
| [0042](0042-xoshiro128-random-generator.md)         | Draw random numbers with xoshiro128\*\* from a 32-bit seed                                             | Accepted |
| [0043](0043-state-hash.md)                          | Hash game state with SHA-256 over a canonical encoding                                                 | Accepted |
| [0044](0044-ecs-storage-and-system-order.md)        | Store components as plain objects and run systems in declared order                                    | Accepted |
| [0045](0045-input-model.md)                         | Feed input to each tick as ordered events, with keys by position or character                          | Accepted |
| [0046](0046-renderer-interface.md)                  | Draw the game state through a backend-neutral renderer, between the last two ticks                     | Proposed |
| [0047](0047-backend-selection.md)                   | Choose WebGPU when it works, WebGL2 otherwise, and nothing older                                       | Proposed |
| [0048](0048-image-settings-files.md)                | Keep each image's settings in a file beside it                                                         | Proposed |
| [0049](0049-active-animations.md)                   | Animate Active objects in logic, with frames per second independent of the tick rate                   | Proposed |
| [0050](0050-object-type-plugin-api.md)              | Give object types to the runtime as plugins that parse, create and run                                 | Proposed |
| [0051](0051-game-screen-fit-and-scroll-keys.md)     | Fit the game screen with bars, whole pixel scales, and no page scrolling                               | Proposed |
| [0052](0052-event-text-syntax.md)                   | Write event sheets as indented lines of calls                                                          | Proposed |
| [0053](0053-syntax-tree-and-generated-code.md)      | Compile each event sheet to one readable module that exports its system                                | Proposed |
| [0054](0054-picking-semantics.md)                   | Pick instances per object, per event, with sub-events inheriting the picking                           | Proposed |
| [0055](0055-event-members-plugin-api.md)            | Declare conditions and actions as data on object types and providers                                   | Proposed |
| [0056](0056-typed-variables-in-three-scopes.md)     | Declare typed variables in the game, scene and object files                                            | Proposed |
| [0057](0057-expressions-in-event-sheets.md)         | Write expressions, comparisons and assignments in event sheets                                         | Proposed |
| [0058](0058-text-and-fixed-layers.md)               | Draw text with the system font, and fix layers to the screen                                           | Proposed |
| [0059](0059-or-lines-and-for-each-loops.md)         | Join conditions with `or` lines and repeat events with `for each`                                                | Proposed |
| [0060](0060-event-functions.md)                     | Declare typed event functions, in a sheet or shared by every scene                                               | Proposed |
| [0061](0061-image-rectangle-collisions.md)          | Collide the rectangles of the images shown, found with a spatial grid                                             | Proposed |
| [0062](0062-behaviors-on-objects.md)                | Give objects a list of behaviors, each from a behavior type                                                       | Proposed |
| [0063](0063-solid-eight-direction-and-platform-movement.md) | Move 8-direction and platform characters against solids, one axis at a time                               | Proposed |
| [0064](0064-replay-files.md)                                | Store replays as canonical JSON files in the project's replays folder                                     | Proposed |
| [0065](0065-golden-replay-workflow.md)                      | Check golden replays with fennec test, updated on purpose with --update                                   | Proposed |
| [0066](0066-editor-state-is-the-project-text.md)             | Keep the open project as its files' text, replaced whole by each edit                                    | Proposed |
| [0067](0067-project-storage-per-platform.md)                | Reach project files through one storage interface per platform                                           | Proposed |
| [0068](0068-desktop-app-permissions.md)                     | Give the desktop app only the folder the user picks                                                      | Proposed |
| [0069](0069-undo-and-redo-keep-earlier-files.md)            | Undo and redo by keeping the project's earlier files                                                     | Proposed |
| [0070](0070-scene-editor-draws-with-the-game-renderer.md)   | Draw the scene editor with the game's renderer, without running the game                                 | Proposed |
| [0071](0071-size-and-variables-per-instance.md)             | Give an instance its own size and variable values                                                        | Proposed |
| [0072](0072-create-projects-in-memory.md)                   | Create a project in memory, and write it when the user saves                                             | Proposed |
| [0073](0073-rename-objects-in-event-sheets.md)              | Rename an object in event sheets too, and keep what events use                                           | Proposed |
| [0074](0074-names-events-take-from-objects.md)              | Rename variables and animations in events, and check animation names                                     | Proposed |
| [0075](0075-event-editor-edits-the-syntax-tree.md)          | The event editor edits the syntax tree, and menus write the text of a line                               | Proposed |
| [0076](0076-play-in-an-isolated-page.md)                    | Play a scene in an isolated page, from JavaScript the editor compiles                                    | Proposed |
| [0077](0077-event-editor-grid.md) | Show events as a grid, with list and text views | Proposed |
| [0078](0078-event-sections.md) | Group events in sections | Proposed |
| [0079](0079-xor-lines.md) | Add `xor` lines for "one or the other, not both" | Proposed |
| [0080](0080-event-titles-and-comments.md) | Keep event titles apart from comments, and let comments have colors | Proposed |
| [0081](0081-time-conditions.md) | Count time in ticks, with "every" and "only once" conditions | Proposed |
| [0082](0082-which-instances-an-action-touches.md) | Say which instances an action touches, and pick a single one | Proposed |
| [0083](0083-project-identity.md) | Identify a project by an ID and a fixed slug, and describe it in its manifest | Proposed |
| [0084](0084-create-projects-in-their-own-folder.md) | Create a project in its own new folder | Proposed |
| [0085](0085-recent-projects.md) | Remember recent projects on the device, and find them again by ID | Proposed |
| [0086](0086-project-picture.md) | Show a 16:9 picture for each project, taken by the editor or chosen | Proposed |
| [0087](0087-scene-order-and-main-scene.md) | Order scenes, and start the game with the first one | Proposed |
| [0088](0088-scene-styles.md) | Give each scene a style that never changes, and treat types of games as starting kits | Proposed |
| [0089](0089-colored-folders.md) | Store a folder in its own file when it has a color or is empty | Proposed |
| [0090](0090-game-window-settings.md) | Let a project choose its window, and how the game fills it | Proposed |
| [0091](0091-autosave.md) | Save every five minutes by default, and only what changed | Proposed |
| [0092](0092-updates-and-release-notes.md) | Ask GitHub for new versions and release notes | Proposed |
| [0093](0093-editor-visual-identity.md) | Give the editor the Graphite look, with Lucide icons | Proposed |
| [0094](0094-where-preferences-are-stored.md) | Keep preferences on the device, and scene aids in `.fennec/` | Proposed |
