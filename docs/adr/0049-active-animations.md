# ADR-0049: Animate Active objects in logic, with frames per second independent of the tick rate

- Status: Proposed
- Date: 2026-12-06
- Deciders: @ThFoxY

## Context

The Active object is the animated sprite of M3. Events will test and change animations
("when the animation has finished", "play the run animation"), so the current frame is
game state and must replay exactly ([ADR-0009](0009-deterministic-runtime-with-replay.md)).
Artists think in frames per second, not in ticks. Frames may come from one sprite sheet or
from one image each ([ADR-0048](0048-image-settings-files.md)).

## Decision

- **Properties.** `fennec.active` has named `animations` and a `startAnimation`. An
  animation has `frames` (a list of pictures, each `{ image, cell? }`), `fps` (above 0, at
  most 1000) and `loop`. Frames of one animation may mix sheets and single images.
- **State in logic.** Each Active instance has an `Animation` component: the animation's
  name, the ticks since it started, the frame shown and whether it has `finished`. The
  system `fennec.active.animate` runs each tick and sets the `Sprite` to the frame
  `floor(ticks × fps / 60)`: wrapped for a looping animation, held on the last frame
  otherwise, which sets `finished`.
- **Computed from the tick count**, not added up frame by frame, so the frame does not
  drift and is the same on every machine. `fps` is independent of the tick rate: 8 fps
  shows a new frame every 7.5 ticks on average.
- **Changing animation.** `playAnimation(world, entity, name)` starts an animation from
  its first frame. Playing the animation already running does nothing, so an event can
  call it every tick. Called before the animate system, as events are, the first frame
  shows at the end of the same tick. An unknown name stops the game at the animate
  system with an error that names the animations the object has.
- **Drawing** is not involved: the renderer only reads the `Sprite`.

Rejected alternatives:

- Animating in the renderer: frames would depend on the refresh rate, and events could not
  test them.
- A duration per frame: more control, but harder to edit; it can be added later as an
  optional property.
- Frames given in ticks per frame: tied to the tick rate, which may become a project
  option.

## Consequences

- Replays and state hashes include the animation state.
- Speed changes, ping-pong, per-frame durations and events on a given frame are later
  additions to the same component.
- The built-in Backdrop object shows one picture and has no animation.
