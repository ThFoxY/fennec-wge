# ADR-0044: Store components as plain objects and run systems in declared order

- Status: Proposed
- Date: 2026-12-06
- Deciders: @ThFoxY

## Context

Game data lives in plain components, apart from the logic that changes it, and is
processed in a stable order ([ADR-0009](0009-deterministic-runtime-with-replay.md)). Jam
games have hundreds to a few thousand instances. The data must be easy to read in a
debugger, to hash ([ADR-0043](0043-state-hash.md)) and later to save.

## Decision

- **Entities** are integers, from 1, given in creation order and never reused within a
  game. A higher number always means created later.
- **Components** are registered by a unique name. Each component type has one table that
  maps an entity to a plain data object: `null`, booleans, numbers, strings, arrays and
  plain objects only.
- **Queries** list the entities that have every component asked for, always in creation
  order, as a new array. Changing the world while going through that array is safe.
  Destroying an entity removes it and its components at once; later lookups find nothing.
- **Systems** are named functions, given once when the game is created. Each tick, the
  runtime updates input first, then runs the systems in the order given, then counts the
  tick. The order never changes during a game.

Rejected alternatives:

- Typed-array columns (struct of arrays): much faster for very many entities, but harder to
  read and debug, and every field must be numeric and declared. It can come later, behind
  the same API, if profiling asks for it.
- Archetype storage: fast queries, but complex, and its iteration order depends on how
  entities move between archetypes.
- Game objects with methods: they mix data and logic, which makes hashing and saving hard.

## Consequences

- Creation order is the one processing order, as the project format already assumes
  ([ADR-0038](0038-canonical-serialization.md)).
- Each query allocates an array. That is cheap at jam-game sizes; the performance budget is
  checked again in M6, when collisions arrive.
- Plugins and compiled events (M4) use the same world API.
