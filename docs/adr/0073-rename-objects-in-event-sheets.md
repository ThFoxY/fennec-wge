# ADR-0073: Rename an object in event sheets too, and keep what events use

- Status: Proposed, changed in part by [ADR-0087](0087-scene-order-and-main-scene.md)
- Date: 2026-12-27
- Deciders: @ThFoxY (maintainer)

## Context

Project files refer to scenes and objects by ID, except event sheets, which name objects so
that people can read them ([ADR-0052](0052-event-text-syntax.md)). Changing the name of an
object in its file alone breaks every sheet that names it. Removing one leaves events that
name nothing (question Q16 of ROADMAP.md).

An object's name in a sheet is not always easy to tell from other words: it may be in a
comment, in a text to show, or in quotes where a condition expects an object, as in
`Gem.collidesWith("Big rock")`.

## Decision

- **Renaming an object renames it in every event sheet**, `functions.events` and disabled
  events included, as one edit. The compiler does it on the syntax tree, and writes the sheet
  back in canonical form: comments, texts, names of events and IDs stay as they are.
- **A string is an object's name only where the plugin declares an object parameter.** The
  compiler finds the condition, action or value called, as when it checks the sheet.
- **An object that events use cannot be removed.** The editor refuses, and lists the files
  and lines. Disabled events count, as they can be enabled again.
- **Otherwise, removing an object removes its instances** from every scene, after a question
  that says how many.
- **Renaming a scene moves its folder and its event sheet.** Nothing refers to a scene by name.
- **A scene cannot be removed when the game or a replay starts with it.** The user first picks
  another start scene. A project thus keeps at least one scene.
- **An object cannot take the name of a built-in of events**, such as `Keyboard`: events could
  not name it.
- **The project is checked after each of these edits**, as after any other
  ([ADR-0066](0066-editor-state-is-the-project-text.md)): one that would add an error is
  refused. Each can be undone.

Rejected alternatives:

- IDs in event sheets: people could no longer read or write them.
- Searching and replacing text: it would change comments and texts that hold the same word.
- Removing the events, or the lines, that use an object: an event that loses a condition may
  run all the time.
- Disabling these events: the user would find events that do nothing, without knowing why.

## Consequences

- A project with errors must be fixed before anything in it can be renamed or removed.
- Until the event editor exists, events that prevent a removal are changed in their file.
- An object renamed by hand in its file still breaks the event sheets; `fennec check` says so.
- In a disabled event, a condition or action that no plugin has does not say which of its
  strings are objects: such a string is not renamed, and does not prevent a removal.
- When events can name scenes, renaming and removing scenes must follow the same rules.
