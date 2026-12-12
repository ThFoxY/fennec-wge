# ADR-0050: Give object types to the runtime as plugins that parse, create and run

- Status: Proposed
- Date: 2026-12-06
- Deciders: @ThFoxY

## Context

Built-in objects are plugins that use the public plugin API
([ADR-0018](0018-built-in-objects-are-plugins.md)). The project format stores an object's
`type` and its `properties` as free JSON; the format package must not depend on plugins,
which sit in the Runtime layer below it. Yet `fennec check` must report bad properties at
their file and line, like any other problem.

## Decision

- **`ObjectType<Properties>`**, exported by `@fennec-wge/runtime`:
  - `type`: a namespaced name, such as `fennec.active`;
  - `parse(properties, { images })`: checks the JSON and returns typed properties, or a
    list of issues, each with a path inside `properties`, a message and a code
    (`invalid-value` or `broken-reference`);
  - `create(world, entity, properties)`: adds the components of a new instance;
  - `systems(objects)`: optional systems that run each tick, given every object of the
    type.
- **One check for both tools.** `checkObjectProperties(types, object, images)` runs
  `parse` and returns the issues. The format package takes such a function as its
  `checkProperties` option and turns the issues into problems at the right line. The CLI
  and the demo pass the core types; the format package stays free of plugins.
- **Starting a game.** `createGame({ data, objectTypes, seed })` parses every object,
  reports all errors at once (an unknown type names the known ones), creates the scene
  entity, then each instance in file order. The game's own systems run before the types'
  systems.
- Object types without a plugin are not checked by `fennec check`, so a project using
  objects of later milestones still loads.

Rejected alternatives:

- Valibot schemas in plugins: the format package would need to understand them, and
  plugin errors would need their own wording rules.
- Properties checked only when the game starts: errors would appear late, without a line
  number.

## Consequences

- `plugins-core` exports `CORE_OBJECT_TYPES` (Backdrop and Active in M3); later built-ins
  add to it.
- Behaviors, events on object types and third-party plugin loading need their own ADRs
  (M4, M6, after v0.1).
- `parse` runs both in `fennec check` and at game start, so it must be fast and pure.
