# ADR-0052: Write event sheets as indented lines of calls

- Status: Proposed
- Date: 2026-12-12
- Deciders: @ThFoxY

## Context

[ADR-0016](0016-own-event-text-syntax.md) asks for Fennec's own readable event syntax, with
its grammar set in M4. The text must merge well in Git
([ADR-0008](0008-merge-friendly-text-format.md)), map one to one to the list editor
([ADR-0026](0026-event-editor-list-layout.md)), and stay simple: one direct condition per
intent. Each scene keeps its sheet in `scenes/<name>/<name>.events`
([ADR-0036](0036-project-layout-and-file-naming.md)).

## Decision

- **One line per item, two spaces per nesting level.** No tabs.
  - `event [id] ["name"]` starts an event. `disabled event …` keeps it in the file but
    does not run it or check its names.
  - `when [not] Owner.member(values)` is a condition, `do Owner.member(values)` an action.
  - An event holds its conditions, then its actions, then its sub-events. Any other order
    is an error.
  - `# text` is a comment, on its own line. It belongs to the event of the next line.
- **Calls.** `Owner` is an object's name, or a built-in provider such as `Keyboard`. A name
  that is not a single word goes in quotes: `"Big coin".moveBy(1, 0)`. The member is a
  camelCase name declared by a plugin ([ADR-0055](0055-event-members-plugin-api.md)). The
  grammar does not depend on plugins: adding one never changes how a file reads.
- **Values are literals in M4:** numbers in JSON syntax, strings in double quotes with JSON
  escapes, `true` and `false`. Expressions and variables come in M5, with `or` blocks,
  loops and functions.
- **Event IDs** follow [ADR-0037](0037-id-format.md). They may be left out by hand;
  `fennec format` adds the missing ones. They give the editor, the debugger and the future
  merge driver a stable handle on each event.
- **Canonical form,** written by `fennec format` and checked by `fennec check`: two spaces
  per level, one space between words, `, ` between values, numbers as JavaScript prints
  them, strings re-escaped, quotes only where needed, at most one blank line in a row,
  LF line endings, a final newline.

Rejected alternatives:

- Sentences declared by plugins (`move Fennec by 2, 0`): readable, but the grammar would
  change with plugins, and renaming a sentence would break files.
- `if … and …:` blocks: compact, but several conditions on one line merge badly and drift
  from the list editor.
- JSON: easy to parse, hard to read and to merge by hand.

## Consequences

- Each condition and action is its own line, so two people editing different events, or
  different lines of one event, rarely conflict.
- Without `or`, a direction with two keys needs two events until M5.
- The reference is [docs/reference/events.md](../reference/events.md).
