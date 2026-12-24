# ADR-0066: Keep the open project as its files' text, replaced whole by each edit

- Status: Proposed
- Date: 2026-12-24
- Deciders: @ThFoxY (maintainer)

## Context

The editor starts in M8 (ROADMAP.md). It must show a project, change it and save it, and
later undo every edit (M9) and keep the visual event editor and the event text in step, both
ways (M10). DESIGN.md asks for one model with two views: all that the editor shows exists
as readable text in the project folder. `@fennec-wge/format` already loads, checks and
formats a project given as a map of paths to text.

## Decision

- **One model.** The editor holds the project as that map of paths to text, with the images
  beside it, in one immutable value, `OpenProject`. What the screen shows is the project
  and the problems that `loadProject` gives for this text, the same as `fennec check`.
- **Edits are functions** that take an `OpenProject` and return a new one, with text written
  by the format's serializer. They use no SolidJS, so they are tested without a browser.
- **SolidJS 2** holds the current value in one signal. Dialogs keep their own values until
  they are confirmed; no other state is shared.
- **Unsaved changes** are the difference between this text and the text last read or saved.

Rejected alternatives:

- A store of objects, scenes and instances, turned into text when saving: a second model
  that can drift from the files, and problems shown would not be those of the saved text.
- A state library: one signal is enough.
- SolidJS 1.9: starting a new app on it would mean a migration soon after.

## Consequences

- Undo and redo (M9) can keep earlier values: they share the text that did not change.
- Each edit checks the whole project again. A drag in the scene editor must become one edit
  when it ends, not one per move. If large projects are slow, `loadProject` can keep the
  results of files that did not change.
- A file that cannot be parsed leaves nothing to show but the problems.
