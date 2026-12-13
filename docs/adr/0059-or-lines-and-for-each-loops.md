# ADR-0059: Join conditions with `or` lines and repeat events with `for each`

- Status: Proposed
- Date: 2026-12-13
- Deciders: @ThFoxY (maintainer)

## Context

M4 events join their conditions with "and" only, so a direction with two keys needs two
events ([ADR-0052](0052-event-text-syntax.md)). M5 adds `or` blocks and for-each loops
(ROADMAP.md). Both must keep one condition per line, so sheets merge
well in Git ([ADR-0008](0008-merge-friendly-text-format.md)), and follow the picking rules
of [ADR-0054](0054-picking-semantics.md) and [ADR-0057](0057-expressions-in-event-sheets.md).

## Decision

- **`or` lines.** `or [not] <test>` joins the `when` line, or `or` line, just above it,
  with any test a `when` line takes:

  ```text
  event "Walk right"
    when Keyboard.keyHeldByPosition("ArrowRight")
    or Keyboard.keyHeldByPosition("KeyD")
    do Fennec.moveAtSpeed(90, 0)
  ```

  - A `when` line and the `or` lines under it form a group; groups are joined by "and", as
    `when` lines are.
  - Every branch of a group is tested, top to bottom, each from the picking the group
    starts with. The group holds when one branch holds.
  - Picking: for each object, the instances picked by the branches that held add up, in
    creation order. A branch that held without picking an object leaves all its
    instances.
- **`for each` lines.** `for each <Object>` is the first line of an event, before its
  conditions:

  ```text
  event "Number the gems"
    for each Gem
    do scene.count += 1
    do Gem.rank = scene.count
  ```

  - The event runs once for each picked instance of the object, in creation order, with
    only that instance picked: its conditions, actions and sub-events.
  - An instance destroyed by an earlier turn of the loop is skipped.

Rejected alternatives:

- A `when any` block with its conditions indented under it: one more level, longer to
  write.
- `or` and `and` inside one `when` line: long lines merge badly, and picking with nested
  parentheses is hard to follow.
- `event each Gem "name"`, in the event line, or `for each` between conditions: shorter,
  or more flexible, but the order of lines becomes subtle. Conditions before the loop fit
  in a parent event.

## Consequences

- The four arrow-key events and their W, A, S, D twins of the demo become four events.
- `Picking` gains a union of branches and a loop over instances; generated code stays one
  block per event.
- A function used in an `or` branch runs even when an earlier branch held.
