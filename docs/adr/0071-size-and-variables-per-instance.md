# ADR-0071: Give an instance its own size and variable values

- Status: Proposed
- Date: 2026-12-27
- Deciders: @ThFoxY (maintainer)

## Context

An instance has only a position and a layer. A floor of 50 tiles is 50 instances, and an
enemy with 5 lives instead of 3 needs an object of its own.
[ADR-0056](0056-typed-variables-in-three-scopes.md) left values per instance for later, when
the editor makes them worth it: the scene editor (M9) does.
[ADR-0061](0061-image-rectangle-collisions.md) left size for later too.

## Decision

- **Optional keys.** A line of `instances.jsonl` may have `width` and `height`, both or
  neither, in whole pixels from 1 to 1,000,000, and `variables`, the values that replace
  those of its object. A key that changes nothing is left out: `"variables":{}` is an error.
  Files without these keys keep their bytes, so the format version stays 1.
- **Checked against the object.** `fennec check` reports a variable the object does not have,
  or a value of another type. The rest keep the object's value, even when it changes later.
- **The object type says how it fills a size.** `ObjectType` gets an optional `resize`:
  `"repeat"` for a Backdrop, which repeats its picture from the top-left corner and cuts the
  last one; `"stretch"` for an Active, which stretches every frame. A type without it, such as
  a Text, ignores the size.
- **State.** The instance gets a `Size` component, only when it has a size: state hashes of
  other games do not change. `rectangleOf` and the renderer read it.
- **Collision grid.** A rectangle that covers more than 256 cells is kept in a list that every
  search reads, instead of in its cells: the largest size would fill 244 million of them.

Rejected alternatives:

- A scale factor: a size in pixels fits the grid of the scene exactly, a factor may not.
- Always stretching: a stretched floor is blurred, and is what tiles exist to avoid.
- `width` or `height` alone: the other would change with the picture.

## Consequences

- A long floor is one instance, one line of text, and one rectangle to collide with.
- An instance keeps its size when its picture changes, as in an animation.
- An image that repeats is sent to the GPU twice: PixiJS wraps the edges of what it repeats,
  which must not show on its other sprites. A repeated cell of a grid costs one draw call per
  instance, so thousands of them are slow; a few long floors are not.
- Events cannot read or change a size yet.
- Renaming or removing a variable of an object makes `fennec check` report the instances that
  set it.
