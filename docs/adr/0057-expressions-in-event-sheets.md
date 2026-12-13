# ADR-0057: Write expressions, comparisons and assignments in event sheets

- Status: Proposed
- Date: 2026-12-12
- Deciders: @ThFoxY

## Context

M4 event sheets take literal values only ([ADR-0052](0052-event-text-syntax.md)). M5 needs
to read and change variables ([ADR-0056](0056-typed-variables-in-three-scopes.md)), compute
values such as `"Score: " + str(scene.score)`, and read values that plugins give, such as an
instance's position. The rules must be checked before the game runs, and keep picking
predictable ([ADR-0054](0054-picking-semantics.md)).

## Decision

- **References:**
  - `game.name` and `scene.name`: game and scene variables. `game` and `scene` are reserved
    words; an object with one of these names is written in quotes, `"game".x()`.
  - `Fennec.name`: a variable of the object `Fennec`.
  - `Fennec.name(…)` and `Provider.name(…)`: a value given by a plugin. Values are declared
    like conditions and actions, with a `returns` type ([ADR-0055](0055-event-members-plugin-api.md)).
  - A bare object name, `Fennec`, as the value of an `object` parameter, such as
    `Gem.isNear(Fennec, 12)`. The condition gets the object's picked instances.
- **Operators:** `+ - * / %` on numbers, `+` on two strings, unary `-`, and parentheses.
  Division and remainder by zero give 0. Mixing a number and a string is an error: `str()`
  turns a value into a string.
- **Functions:** `str(value)`, `floor(n)`, `round(n)`, `abs(n)`, `min(a, b)`, `max(a, b)`,
  and `random(n)`, a whole number from 0 to n − 1 drawn from the game's seeded generator
  ([ADR-0042](0042-xoshiro128-random-generator.md)).
- **Conditions:** `when` is followed by a plugin condition, or by a comparison
  `a <op> b` with `=`, `!=` (any type, both sides alike), `<`, `<=`, `>`, `>=` (numbers), or
  by a boolean value. `not` works on all three.
- **Actions:** `do` is followed by a plugin action, or an assignment to a variable:
  `=` (any type), `+=` (numbers, or strings to append), `-=` (numbers).
- **Picking:**
  - A comparison or a boolean value that reads an object keeps the instances it is true
    for, like a plugin condition. It may read one object only; one that reads none tests
    the game once.
  - Arguments are computed for each instance a condition tests or an action runs on.
    There, the object of the condition or action means that instance.
  - Any other object means its first picked instance, in creation order. With none, a value
    is 0, `""` or `false`, by type.
  - An assignment to an object variable runs once per picked instance; to a game or scene
    variable, once.
- **Destroying.** An instance destroyed during a tick leaves every picking at once: later
  conditions and actions of the tick skip it.
- **Type checks.** The compiler knows each expression's type, and reports a mistake at its
  line and column. Generated code reads variables through `EventLibrary` and `Picking`.

Rejected alternatives:

- `$score` sigils: no reserved words, but harder to read for beginners.
- Variable actions such as `Scene.addToVariable("score", 10)`: unchecked names, and close to
  the untyped values of older engines.
- `==` for equality: the built-in comparisons already use `=`, and `=` in a condition can
  only compare.
- Comparisons that read two objects: which instances they pick is unclear. A plugin
  condition with an `object` parameter, such as `isNear`, says it plainly.

## Consequences

- `ParameterType` gains `object`; object types and providers gain `values`.
- `fennec format` writes expressions in one canonical way: one space around binary
  operators, none inside parentheses.
- `or` blocks, for-each loops and event functions come in the second part of M5.
