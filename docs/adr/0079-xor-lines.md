# ADR-0079: Add `xor` lines for "one or the other, not both"

- Status: Proposed
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

[ADR-0059](0059-or-lines-and-for-each-loops.md) joins tests with "and" and `or`. "Only one of
these" can be written with `not` and two events, but beginners look for it by name: left or
right, not both.

## Decision

- **`xor [not] <test>`** joins the `when` line, or `xor` line, just above it. The group holds
  when exactly one of its tests holds.

  ```text
  when Keyboard.keyHeldByPosition("ArrowLeft")
  xor Keyboard.keyHeldByPosition("ArrowRight")
  ```

- **One word per group.** `or` and `xor` in the same group are an error.
- **Picking.** The tests of a group are either all about the game, such as keys, or all about the
  same object. In that case the group keeps the instances for which exactly one test is true. A
  mix is an error, with a message that says so.
- **In the editor**, the word between two conditions is a button: "and", "or", "xor". A bracket
  joins the conditions of an `or` or `xor` group.

Rejected alternatives:

- "An odd number of tests holds", the meaning in logic: with three tests, it is true when all
  three hold, which surprises.
- A mix of game tests and object tests: no rule for the instances kept is easy to explain.
- Parentheses and nested groups: rejected in ADR-0059.

## Consequences

- `Picking` gains a second way to join branches, and the generated code one more form.
- Every test of an `xor` group runs, as in an `or` group.
