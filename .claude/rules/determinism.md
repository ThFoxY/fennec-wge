---
paths:
  - "packages/runtime/**"
  - "packages/plugins-core/**"
  - "packages/compiler/**"
---

# Determinism

The same inputs must always produce the same game state, so any session replays exactly
([ADR-0009](../../docs/adr/0009-deterministic-runtime-with-replay.md)). `pnpm check:determinism`
enforces the banned APIs below in `packages/runtime/src` and `packages/plugins-core/src`.

## Banned in logic code

| API                                                          | Use instead                        |
| ------------------------------------------------------------ | ---------------------------------- |
| `Math.random`, `crypto.getRandomValues`, `crypto.randomUUID` | The game's seeded random generator |
| `Date`, `Date.now`, `performance.now`                        | The tick count (game time)         |
| `setTimeout`, `setInterval`, `requestAnimationFrame`         | Work scheduled in ticks            |

Only `packages/runtime/src/host/` may use the real clock and frame APIs. Host code turns
real time into ticks and never changes game state itself.

## Rules

- **Fixed timestep.** Logic runs only inside ticks, at a fixed rate. Rendering reads state
  and interpolates between ticks; it never writes game state.
- **One seeded generator per game.** Every random draw goes through `game.random`, in a
  fixed order ([ADR-0042](../../docs/adr/0042-xoshiro128-random-generator.md)).
- **Speeds per second.** Multiply by `TICK_SECONDS`; never assume 60 ticks per second, as
  the tick rate will become a project option
  ([ADR-0041](../../docs/adr/0041-fixed-tick-rate-and-game-loop.md)).
- **Stable order.** Instances are processed in creation order. Systems run in the
  documented order. Events run top to bottom, once per tick.
- **No iteration over unordered data** whose order could change: do not rely on the order
  of object keys built from user data, or of `Set`/`Map` filled in a varying order. Sort by
  ID or creation order when order matters. `world.query` already gives creation order.
- **No locale rules.** Use `toLowerCase`, never `toLocaleLowerCase` or `localeCompare`:
  their result depends on the machine.
- **Data and logic apart.** Instance data lives in plain, serializable components. State
  must be hashable for replays.
- **No I/O in logic.** No file, network, DOM or storage access inside a tick. Inputs enter
  through the input system and are recorded.
- **Floating point.** Avoid results that depend on evaluation order. Cross-browser math
  identity (`Math.sin`, …) is not guaranteed in v0.1; do not promise it.
- **Generated code** (compiler output) follows all of these rules too.

When you need an exception, stop and ask. Do not add a host folder or an ignore entry to
get around the check.
