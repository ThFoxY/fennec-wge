# ADR-0082: Say which instances an action touches, and pick a single one

- Status: Accepted
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

With implicit picking ([ADR-0054](0054-picking-semantics.md)), an action on `Gem` touches every gem,
or only those its conditions picked. Beginners cannot tell which: "why did all my enemies die?".
Nothing picks a single instance either, short of comparing positions by hand.

## Decision

- **A label on each action**, worked out from the sheet and never stored:
  - "All gems", when no condition of the event or of its parents picks gems;
  - "Matching gems", when one does;
  - "One gem", when the pick is a single one, or in `for each Gem`.
- **"Show them in the scene"** lights up the instances of the object placed in the scene. Which of
  them match a condition is known only while the game runs, and the editor says so.
- **Two new conditions** of every object keep one of the instances still picked:
  - `Gem.pickNearest(Fennec)`: the closest to the first picked fennec, measured from top-left to
    top-left like `isNear`. At the same distance, the oldest wins.
  - `Gem.pickRandom()`: one at random, from the seeded generator
    ([ADR-0042](0042-xoshiro128-random-generator.md)).

  Both are false when no instance is left. `not` before them is an error.

Rejected alternatives:

- A choice "one or all" on each action: a second system beside picking, which could contradict
  it.
- Automatic warnings when an action touches all instances: often it is what the user wants.

## Consequences

- Copies of an object placed in a scene are instances of one object, in the docs and in the
  editor: an event never lists them one by one.
- The compiler gives the editor, for each action, which objects are picked at that point.
- The picking debugger (v0.3) will show the real instances while the game runs.
