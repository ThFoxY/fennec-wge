# ADR-0041: Run game logic at a fixed 60 ticks per second

- Status: Proposed
- Date: 2026-12-06
- Deciders: @ThFoxY

## Context

A deterministic runtime needs logic steps of a fixed length
([ADR-0009](0009-deterministic-runtime-with-replay.md)). Screens refresh at 60, 120, 144 Hz
or more, and browsers skip frames when the machine is busy or the tab is hidden. Game
logic must not depend on any of this.

## Decision

- **60 ticks per second, fixed.** A tick is one step of game logic. Game time is the tick
  count; logic never sees real time or a frame delta. Code that needs seconds uses the
  constant tick length, 1/60 s.
- **The host turns real time into ticks.** Only `packages/runtime/src/host/` reads the
  clock. Each frame, it adds the real time elapsed to an accumulator and runs one tick per
  1/60 s it holds, in order.
- **At most 5 ticks per frame.** If the machine falls further behind, the extra whole
  ticks are dropped and only the fraction of a tick is kept: the game slows down instead
  of freezing while it tries to catch up.
- **Paused when hidden.** While the page is hidden, no tick runs. When it comes back, the
  host starts counting again from that moment, so no time is caught up.
- **Interpolation.** After running its ticks, the host gives the renderer (M3) the fraction
  of a tick left in the accumulator, from 0 to 1, to draw between the last two states.
  Rendering never changes game state.

Rejected alternatives:

- A variable timestep, with logic scaled by the frame delta: results would depend on the
  frame rate, so replays would not match.
- One tick per screen frame: a game would run twice as fast on a 120 Hz screen.
- 120 ticks per second: finer timing, but twice the work for every second of play, with
  little gain for jam games.

## Consequences

- The same inputs on the same ticks give the same game, on any screen.
- The tick rate is a constant for now. Making it a project option, as planned, needs a
  format change and an ADR that supersedes this one. Built-in behaviors must therefore
  express speeds per second and multiply by the tick length, never assume 60.
- Above 5 ticks behind per frame, a slow machine plays the game in slow motion.
