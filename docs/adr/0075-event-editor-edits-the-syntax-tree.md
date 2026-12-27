# ADR-0075: The event editor edits the syntax tree, and menus write the text of a line

- Status: Proposed
- Date: 2026-12-27
- Deciders: @ThFoxY (maintainer)

## Context

The event editor is a list, conditions on the left and actions on the right
([ADR-0026](0026-event-editor-list-layout.md)). It shows the file people also write by hand
([ADR-0016](0016-own-event-text-syntax.md)), so it must keep their comments, their blank lines
and the order of their events. It must also show every line the syntax allows, such as a long
calculation, although menus cannot offer them all.

## Decision

- **The list is a view of the syntax tree** the compiler gives
  ([ADR-0053](0053-syntax-tree-and-generated-code.md)). An edit changes the tree, and the
  compiler writes it back. The editor keeps no other model of events, and the project check
  that follows every edit ([ADR-0066](0066-editor-state-is-the-project-text.md)) refuses what
  would add an error.
- **A line has one form: its text.** Menus fill a draft, the draft gives a text, and the parser
  of event sheets reads that text, as it reads the file. The dialog shows it while menus
  change. Any line can also be written as text.
- **A line that menus cannot show opens as text**, such as one of a disabled event that names
  an object removed.
- **A value is a calculation**, written as in the file, with a menu to insert variables and
  values. A text, a yes or no and a choice have their own field, until the user asks to
  calculate them.
- **Menus come from what plugins declare** ([ADR-0055](0055-event-members-plugin-api.md)): a new
  condition is in the editor without a change there. Only the keys of `Keyboard` have a field
  of their own, which waits for a key.
- **Comments just above a line or an event go with it** when it moves, is copied or removed.
  Comments with a blank line after them stay in their place.
- **Moving a line keeps what the event tests**: a `when` moves with its `or` lines, and an `or`
  stays in its group. When the `when` of a group goes, its next `or` takes its place.
- **Functions are in the same list**, those of a scene and the shared ones. Their first line is
  edited as text.
- **What would freeze the page is not shown**: a sheet of more than 5,000 lines or 32 events
  inside each other, and the entries of a menu after the first 1,000. The file, or the text of
  a line, can still have them.

Rejected alternatives:

- Editing the text of the file line by line: moving an event with its comments and its
  sub-events needs the tree.
- Blocks to drag, or a flow chart: see [ADR-0026](0026-event-editor-list-layout.md).
- A builder for calculations: many clicks for `Fennec.x() + 8`, and one more thing to learn.

## Consequences

- The file keeps its meaning and its layout, whoever changed it last.
- The editor writes the canonical form of a sheet, as `fennec format` does.
- Lines with a syntax mistake are not in the tree. The editor says so, and refuses edits until
  the file is corrected, as for any other error of a project.
- Events cannot be dragged, or moved into another event or another scene yet: the file can.
- Calls do not follow a new name of a function: the editor refuses it while events call it.
