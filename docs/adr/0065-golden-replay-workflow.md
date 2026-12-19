# ADR-0065: Check golden replays with fennec test, updated on purpose with --update

- Status: Proposed
- Date: 2026-12-19
- Deciders: @ThFoxY (maintainer)

## Context

Gameplay must never change silently (ROADMAP.md, M7). Replays hold the state hashes a game
reached ([ADR-0064](0064-replay-files.md)). They need a command that replays them without
a screen, in CI and on contributors' machines, and a way to record them before the editor
exists (M8 and later).

## Decision

- **`fennec test [folder]`** loads and checks the project like `fennec check`, compiles
  each scene's event sheet with the built-in plugins, then runs every replay headless and
  compares its checkpoints and final hash. It prints one line per replay. When a replay
  differs, it says the first second whose checkpoint differs, or that only the end
  differs, and exits with 1. A project with errors exits with 1 before any replay runs; a
  project without replays passes and says so.
- **`fennec test --update`** runs the replays and writes the hashes they now reach. A pull
  request that changes gameplay on purpose updates them, and says why in its description
  (.claude/rules/testing.md).
- **Recording.** The runtime's `ReplayRecorder` records a game from its first tick. The
  browser host can report each tick's input events to it, or play a replay's events
  instead of the keyboard. The render demo uses both: a record button that restarts the
  scene and downloads the file, and `?replay=<name>` to watch one.
- **CI** runs `fennec test` on the demo project on Windows, macOS and Linux, as part of
  `pnpm verify`.

Rejected alternatives:

- Golden replays as Vitest tests only: game makers would need the repository's test setup
  to check their own games.
- No `--update`, replays re-recorded by hand after each intended change: slow, and
  re-recording rarely plays the same way twice.

## Consequences

- Identity is checked on the same build and on the three OSes in CI; a replay recorded in
  a browser and replayed in Node.js relies on both using the same math, which CI shows.
- `fennec test` compiles TypeScript output with Node.js's `stripTypeScriptTypes`, so it
  needs Node.js 24 or later, like the rest of the tools.
- `fennec test` runs a project's compiled events in Node.js, with its full rights, also in
  CI on pull requests. This is safe only while the compiler emits nothing but its own
  code: names are checked identifiers, text values are escaped string literals, and
  events reach only the members plugins declare. Any change to code generation must keep
  that true.
- A replay of a scene that changes scene by event will need the scene changes in the
  runtime first.
