# ADR-0061: Collide the rectangles of the images shown, found with a spatial grid

- Status: Proposed
- Date: 2026-12-18
- Deciders: @ThFoxY (maintainer)

## Context

M6 adds collisions, the Solid, 8-direction and platform behaviors, and a condition that
tests whether two objects touch (ROADMAP.md). Movement must work with zero configuration
and stay deterministic ([ADR-0009](0009-deterministic-runtime-with-replay.md)). Instances
have no rotation or scale yet. An instance shows an image, or a cell of an image grid
([ADR-0048](0048-image-settings-files.md)); a grid's settings give its cell size, but
nothing in the project's text files gives the size of a plain image, and the game logic
never decodes images.

## Decision

- **Shape.** An instance's collision rectangle is the image or grid cell it shows: its
  `Sprite`, at its `Position` (top-left corner), the size of the cell or of the whole
  image. It follows the animation frame shown. An instance without a sprite, such as a
  Text, has no rectangle and never collides.
- **Overlap.** Two rectangles overlap when they share an area: touching edges do not. A
  character standing on a floor therefore does not overlap it.
- **Image size.** `@fennec-wge/format` reads the width and height of each image from the
  first bytes of its file (PNG, JPEG and WebP headers), without decoding it.
  `loadProject` takes these bytes in a new option, `imageHeaders`, and gives each
  `ProjectImage` its `width` and `height`. The CLI reads at most the first 64 KiB of each
  image; an image whose size cannot be read is an `unreadable-file` problem. Project files
  do not change. A plain image whose size is unknown stops the game, with a clear error,
  the first time a collision needs it.
- **Runtime.** Collision detection lives in `@fennec-wge/runtime`, used by every object
  type and behavior: `rectangleOf(world, entity)`, `overlaps(a, b)`, and a `SpatialGrid`
  of 64-pixel cells that finds the rectangles a rectangle overlaps without testing every
  pair. Results come in creation order. Grids are built when needed: a behavior builds the
  grid of solids once per tick; a condition builds one over the instances it compares.
- **Pair conditions.** Plugins may declare a condition that tests pairs of instances of
  two objects, such as `Fennec.collidesWith(Gem)`. Its first parameter is the other object.
  It picks both sides: the instances of the object that touch a picked instance of the
  other, and the picked instances of the other that they touch. With `not`, it keeps the
  instances that touch none and leaves the other object's picking alone. It refines
  [ADR-0054](0054-picking-semantics.md), where a condition picks only its own object.

Rejected:

- **A settable hitbox per object.** Useful for a character narrower than its image, but
  not needed for zero configuration; it can be added later as an optional property.
- **Pixel-perfect collisions.** Slower, and characters catch on the edges of platforms.
- **Sizes written in the image settings files.** The size would be stored twice, and every
  project would change.
- **Grids only.** A plain image that never collides would surprise beginners.

## Consequences

- Behaviors and conditions share one definition of a collision.
- Every caller of `loadProject` that runs collisions must pass image headers: the CLI, the
  render demo and the tests do.
- A hitbox, rotation or scale later changes only `rectangleOf`.
