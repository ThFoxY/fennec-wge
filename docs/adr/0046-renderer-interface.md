# ADR-0046: Draw the game state through a backend-neutral renderer, between the last two ticks

- Status: Proposed
- Date: 2026-12-06
- Deciders: @ThFoxY

## Context

[ADR-0013](0013-renderer-interface-with-pixijs.md) puts PixiJS behind a Fennec renderer
interface and leaves that interface to M3. Logic runs at a fixed 60 ticks per second
([ADR-0041](0041-fixed-tick-rate-and-game-loop.md)), but screens refresh at 60, 120 or
144 Hz, so frames fall between ticks. Logic must stay deterministic
([ADR-0009](0009-deterministic-runtime-with-replay.md)): drawing must never change state.
3D may come later ([ADR-0019](0019-2d-first-3d-ready.md)).

## Decision

- **Two parts.** `@fennec-wge/renderer` has a `Renderer`, which reads the game state and
  builds a frame, and a `RenderBackend`, which draws frames: `resize`, `draw`, `destroy`
  and the `name` of the graphics API in use. The frame is plain data: a background color
  and a list of sprites (image, grid cell, horizontal flip, position on the screen). Only
  the backend knows PixiJS; it lives in the `@fennec-wge/renderer/pixi` entry, so tests
  and a future backend do not load it.
- **Read only.** The renderer reads components (`Position`, `Sprite`, `SceneInstance`,
  the scene and its `Camera`) and never writes. `Sprite` is game state like `Position`:
  it lives in the runtime, object types set it, and the state hash includes it. Logic
  does not know how, or whether, it is drawn.
- **Interpolation.** The host calls `capture()` after each tick a frame may draw (the
  last two of a frame that catches up), and the renderer keeps the last two states of
  sprites, positions and camera. Each frame, `draw(alpha)` draws between them, with
  `alpha` from 0 to 1 given by the host. It reads only captured states. The screen is one tick behind logic,
  at most 1/60 s, in exchange for smooth motion at any refresh rate.
- **Pixel mode.** When the project filters textures as pixels, sprite and camera
  positions are rounded to whole game pixels after interpolation.
- **Draw order.** By layer index, then by creation order. Creation order is the order of
  instances in the scene file, so it is stable and merge-friendly. Layers are small
  indexes, so a counting sort orders a frame with no comparison.
- **Camera.** The scene entity has a `Camera`, the point at the center of the screen.
  The screen stays inside the scene; a scene smaller than the screen is centered.
- **Positions.** A `Position` is the top-left corner of the sprite, in game pixels.
  Origins and rotation come with the objects that need them.

Rejected alternatives:

- PixiJS objects as the game state: logic would depend on the renderer and could not run
  headless.
- Drawing only the last tick: motion stutters when the refresh rate is not a multiple of 60.
- Extrapolating past the last tick: no lag, but objects overshoot walls and then snap
  back.

## Consequences

- Games run headless with no renderer at all, as tests and replays need.
- A new backend implements four members; the renderer and its tests stay unchanged.
- Origins, rotation, scale, opacity and text join the frame when their objects arrive.
- The renderer copies every drawn sprite each tick, into entries it reuses from tick to
  tick. That is cheap at jam sizes; a dirty flag can come if profiling asks for it.
