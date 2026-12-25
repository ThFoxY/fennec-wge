# ADR-0069: Undo and redo by keeping the project's earlier files

- Status: Proposed
- Date: 2026-12-25
- Deciders: @ThFoxY (maintainer)

## Context

DESIGN.md asks that every edit can be undone. The editor holds the project as the text of its
files, in one immutable value, and each edit makes a new one
([ADR-0066](0066-editor-state-is-the-project-text.md)). M9 adds edits that come fast: placing
and moving instances, changing layers.

## Decision

- **Earlier files.** The open project keeps the files as they were before each edit, and those
  each undo left. Undo and redo put them back and load them like any edit. Files that did not
  change are shared, so a step costs the text of the files it changed.
- **One way in.** Every edit goes through one function that adds the step, so none can forget
  it: scenes, layers, and image imports too.
- **One gesture, one step.** A drag, or an arrow key held down, is shown as it goes and
  becomes one edit when it ends. An edit that changes nothing adds no step.
- **100 steps**, for the whole project, not one list per scene.
- **Saving keeps the steps.** After a save, undo goes back past it, and the project has unsaved
  changes again. When a save finds that something else changed other files, such as a
  `git pull`, the steps are dropped: undoing would silently undo a teammate's work too.
- **Not saved.** The steps go when another project opens or the editor closes. Git keeps the
  long history.

Rejected alternatives:

- A command with its inverse for each edit: less memory, but each new edit needs an inverse
  that must be exactly right, and a wrong one corrupts the project.
- Differences between texts: smaller steps, more code, and no need at the size of jam games.

## Consequences

- New edits, such as those of the event editor (M10), get undo for free.
- An undo checks the whole project again, like an edit: about 20 ms with 1,000 instances in a
  scene, 85 ms with 5,000 (measured in Node.js on a desktop).
- A step in a scene of 5,000 instances holds about 450 KB: 100 steps are about 45 MB.
