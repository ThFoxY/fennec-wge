# ADR-0063: Move 8-direction and platform characters against solids, one axis at a time

- Status: Proposed
- Date: 2026-12-18
- Deciders: @ThFoxY (maintainer)

## Context

M6's acceptance test is a character that runs and jumps across platforms, with
ready-made movement that works with zero configuration (ROADMAP.md). Collisions are the
rectangles of [ADR-0061](0061-image-rectangle-collisions.md); behaviors follow
[ADR-0062](0062-behaviors-on-objects.md). Speeds are per second, and a tick lasts
`TICK_SECONDS` ([ADR-0041](0041-fixed-tick-rate-and-game-loop.md)).

## Decision

- **Solid** (`fennec.solid`, no properties): instances of an object with this behavior
  stop 8-direction and platform characters.
- **Moving against solids.** A character moves along x, then along y. On each axis it
  stops at the edge of the nearest solid in its way, found in the rectangle it sweeps, so
  it never passes through a wall, however fast. A solid the character already overlaps
  does not block it, so that it can get out.
- **8-direction** (`fennec.eight-direction`). Properties and defaults: `maxSpeed` 120,
  `acceleration` 1200 and `deceleration` 1200 (pixels per second, per second), and
  `defaultControls` true. Diagonal moves are as fast as straight ones. A blocked axis
  loses its speed.
- **Platform** (`fennec.platform`). Properties and defaults: `maxSpeed` 120,
  `acceleration` 1000, `deceleration` 1000, `gravity` 900, `jumpSpeed` 300 (a jump about 50
  pixels high), `maxFallSpeed` 500, and `defaultControls` true. A character is on the
  floor when a solid touches its bottom edge. A jump starts only from the floor. Hitting a
  ceiling stops the rise; landing stops the fall.
- **Default controls.** Keys found by position, so they work on every keyboard layout:
  the arrow keys or W, A, S, D for 8-direction; ← → or A, D to run and Space, ↑ or W to
  jump for platform. A jump starts when the key is pressed, not while it is held. With
  `defaultControls` false, only `simulateControl` drives the character.
- **Event members.** Both: `simulateControl(control)`, `setMaxSpeed(speed)`, `stop()`,
  `isMoving()`, `speedX()`, `speedY()`. Platform also: `isOnFloor()`, `isJumping()`,
  `isFalling()`, `setJumpSpeed(speed)`, `setGravity(gravity)`.
- Behaviors move instances only; animations and flipping stay with the event sheet.

Rejected:

- **A physics engine.** Heavier, harder to keep deterministic, and harder to tune for
  arcade movement.
- **Pushing a character out of a solid it starts in.** It would jump to a surprising
  place; getting out freely is simpler to predict.
- **Coyote time, jump buffering, slopes and jump-through platforms** in M6. They can be
  added as properties later without changing these defaults.

## Consequences

- A platform level needs only Solid floors and a character with Platform.
- Moving solids do not carry or push characters yet. The solids are gathered once per
  tick, before characters move: two characters that are both solid see each other where
  they were at the start of the tick, and once they overlap they pass through each other.
- A character ignores solids it already overlaps, so that it can get out of them. If its
  animation switches to a larger plain image, its rectangle can grow into a floor or a
  wall, and it falls or walks through. Frames of one grid, all the same size, avoid it.
- The default values suit 16-pixel tiles at the default resolution; games tune them with
  properties or actions.
