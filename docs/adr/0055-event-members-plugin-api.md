# ADR-0055: Declare conditions and actions as data on object types and providers

- Status: Proposed
- Date: 2026-12-12
- Deciders: @ThFoxY

## Context

Built-in objects use the public plugin API
([ADR-0018](0018-built-in-objects-are-plugins.md),
[ADR-0050](0050-object-type-plugin-api.md)). The compiler, the editor and the docs must
list every condition and action, with its parameters, without running it. Input and
other game-wide tests are not objects.

## Decision

- **Members as data.** A condition or an action has a one-sentence `description` and its
  `parameters`. Each parameter has a camelCase `name`, a `type` (`number`, `string` or
  `boolean`), a description, and for strings an optional list of `choices`. Logic is a
  function next to the data: `test` for a condition, `run` for an action. It gets the
  game, the instance's entity for object members, and the checked argument values.
- **On object types.** `ObjectType` gains optional `conditions` and `actions`, records keyed
  by camelCase names. Only own properties count, so `toString` is never a member.
- **Providers.** An `EventProvider` has a PascalCase `name`, such as `Keyboard`, and global
  `conditions` and `actions`. An object with a provider's name cannot be used in event
  sheets; the check says to rename it.
- **Wiring.** `createGame` takes `providers` and `events`, the factory a compiled sheet
  exports. `EventLibrary` looks members up once when the game starts, and `Picking` runs
  them each tick ([ADR-0054](0054-picking-semantics.md)).
- **Built-ins in M4,** in plugins-core:
  - `Keyboard`: `keyHeldByPosition`, `keyPressedByPosition`, `keyReleasedByPosition`, and
    the same three `ByCharacter`.
  - `Scene`: `justStarted`.
  - Every built-in object: `compareX`, `compareY`, `setPosition`, `moveBy`, `moveAtSpeed`
    (pixels per second), `keepInScene`, `centerCamera`.
  - Active: `isFlipped`, `animationIs`, `animationFinished`, `playAnimation`,
    `setFlipped`.

Rejected alternatives:

- Valibot schemas for parameters: the compiler and the editor would have to interpret
  them; three literal types are enough until expressions (M5).
- Members registered by name in a global registry: order-dependent, and harder to check.

## Consequences

- `keepInScene` and `centerCamera` take the instance's size as values, until objects have
  sizes (M6, collisions).
- String values are checked for their type only: animation names and key codes are not
  checked yet (ROADMAP Q12).
- `Scene.justStarted` is true on the game's first tick; scene changes will make it the
  scene's own first tick.
- Expressions (M5) add a `returns` type to members; behaviors (M6) declare members the same
  way.
- `fennec check` checks event sheets with the built-in plugins, like object properties.
