# ADR-0080: Keep event titles apart from comments, and let comments have colors

- Status: Accepted
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

An event may have a name, and a comment may stand above it
([ADR-0052](0052-event-text-syntax.md)). The editor must not make them look alike: one names an
event, the other is free text about what follows. Long sheets also need comments that stand out.

## Decision

- **The title of an event is its name**, `event "Collect a gem"`. It is optional: a new event has
  none. The user can type one when creating a condition, or later. The format does not change.
- **A comment is free text**, usually between events. It is never the title of an event, but it
  still moves with the event just under it ([ADR-0075](0075-event-editor-edits-the-syntax-tree.md)).
- **Colors.** A comment may start with two colors, background then text, in brackets:

  ```text
  # [#3f5a3f #f4f2ea] Three lives. A cactus takes one.
  ```

  Without them, it takes the colors of the editor. The brackets count only at the start of the
  first line of a comment, with exactly two colors.

Rejected alternatives:

- Colors in a separate file: they would be lost when the text is copied.
- A `comment` keyword: `#` already works, and stays readable for people who know code.
- Colors on titles: the number of the event already takes those of its section
  ([ADR-0078](0078-event-sections.md)).

## Consequences

- An older parser reads a colored comment as plain text: nothing breaks.
- The editor warns when the contrast between the two colors is under 4.5:1.
