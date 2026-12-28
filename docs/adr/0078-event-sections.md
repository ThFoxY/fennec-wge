# ADR-0078: Group events in sections

- Status: Proposed
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

A sheet of 50 events is hard to find one's way in. Comments
([ADR-0052](0052-event-text-syntax.md)) explain, but cannot fold, move or turn off a group.
Parent events group too, but they change picking and need conditions.

## Decision

- **Syntax.** `section [id] "name" [icon <name>] [colors <background> <text>]` starts a section.
  What is indented under it belongs to it: events, comments and other sections.

  ```text
  section "Gems" icon gem colors #6b5430 #f4f2ea
    event "Collect a gem"
      when Gem.isNear(Fennec, 12)
      do Gem.destroy()
  ```

- **No effect on the game.** Events run in the order of the sheet, whatever their section.
  Picking does not pass through sections.
- **`disabled section`** turns off everything inside it, as `disabled event` does. The events
  inside keep their own state for when the section is turned on again.
- **Place.** A section is at the top level or in another section, never in an event or a
  function. Functions stay outside sections.
- **Icons** are names from a list of about 60 that Fennec ships. An unknown name is a warning.
- **In the editor**, a section folds, and the number of each of its events takes its colors. Its
  menu adds an event, renames, turns off, removes it with its events, after a question, or
  removes it alone and keeps its events. Folding is editor state, kept in `.fennec/`.

Rejected alternatives:

- Special comments (`# --- Gems ---`): the parser could not tell where they end.
- Parent events without a condition: they would add a nesting level to the generated code and
  to picking.

## Consequences

- The parser, the formatter, the compiler and every edit of the editor learn one new node.
- Putting events in a section indents them: Git shows these lines as changed.
