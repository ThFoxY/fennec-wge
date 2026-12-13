# ADR-0056: Declare typed variables in the game, scene and object files

- Status: Proposed
- Date: 2026-12-12
- Deciders: @ThFoxY

## Context

M5 lets games keep values, such as a score or a number of lives. Older event-based engines
give each object a few untyped values named by letter, which become hard to follow as a
game grows (PRODUCT.md). Variables must stay readable and merge well
in Git ([ADR-0008](0008-merge-friendly-text-format.md)), and be part of the game
state, so replays stay identical ([ADR-0009](0009-deterministic-runtime-with-replay.md)).

## Decision

- **Three scopes,** each declared by a `"variables"` key in its file:
  - `fennec.json`: game variables, one set for the whole game;
  - `scene.json`: scene variables, one set while the scene runs;
  - each `.object.json`: object variables, one set per instance.
- **A map from name to initial value,** such as `"variables": { "lives": 3, "title": "" }`.
  Keys are sorted like every JSON key of the format, so two people adding variables merge
  cleanly. The key is required; a file with no variable writes `{}`.
- **The type comes from the initial value:** `number` (finite), `string` or `boolean`.
  A variable keeps its type: the compiler refuses to store another type in it.
- **Names** start with a letter, then letters, digits or `_`, 64 characters at most. They
  are case-sensitive. Each scope has its own names.
- **In the runtime,** each set is a plain record in a `Variables` component: on each
  instance, on the scene's entity, and on an entity created for the game. Variables are
  hashed with the rest of the state.
- **Format version.** Format v1 is changed in place: it stays a draft until v0.1.0
  ([ADR-0039](0039-format-versioning-and-migrations.md)).

Rejected alternatives:

- A list of `{ name, type, value }`: longer, and the type repeats what the value says.
- Scene variables declared in the event sheet: two ways to declare, depending on the scope.
- Values set per instance in `instances.jsonl`: useful, but it needs the editor to be
  worth it; every instance starts with its object's values for now.

## Consequences

- Event sheets read and change variables ([ADR-0057](0057-expressions-in-event-sheets.md)).
- `fennec check` reports a variable whose value is not a number, a string or a boolean, or
  whose name is not valid.
- Game variables will keep their values across scene changes, when scenes can change.
- Every project file written before M5 needs its `"variables": {}` key; `fennec format`
  does not add it, since a missing key is an error of the format.
