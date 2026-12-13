# ADR-0060: Declare typed event functions, in a sheet or shared by every scene

- Status: Proposed
- Date: 2026-12-13
- Deciders: @ThFoxY (maintainer)

## Context

Advanced logic in v0.1 uses events, variables, loops and functions, not a scripting
language ([ADR-0017](0017-no-scripting-language-in-v0-1.md)). Games repeat the same
actions in several events, such as adding points and showing the score, and compute the
same values in several places. M5 adds event functions (ROADMAP.md).

## Decision

- **Declaration.** `function name(parameter: type, …)` at the top level of a sheet, with
  `: type` after the parentheses when it returns a value. Types are `number`, `string` and
  `boolean`. Its body is that of an event: conditions, `or` lines, actions, sub-events, and
  an optional `for each` line first.

  ```text
  function addScore(points: number)
    do game.score += points
    do Score.setText("Score: " + str(game.score))

  function danger(distance: number): number
    when distance < 20
    return 3
  ```

- **Names.** camelCase, unique among the functions a sheet sees, and none of the built-in
  functions (`str`, `floor`, `round`, `abs`, `min`, `max`, `random`) or keywords. A
  parameter is read by its bare name in the body; it cannot have an object's name.
- **Calls.** `do addScore(10)` as an action, or `danger(Fennec.x())` in an expression, for
  a function that returns a value. Arguments are checked like those of plugin members.
- **`return`.** `return <value>` ends the function with its value; a bare `return` ends a
  function that returns nothing. A function that ends without `return` gives `0`, `""` or
  `false`.
- **Picking.** The body starts from the caller's picking, like a sub-event, and never
  changes it. Called for one instance, in a condition or action of an object, it sees only
  that instance picked. A function in a condition runs, actions included, for each
  instance tested.
- **Recursion.** A function may call itself or others. At more than 64 nested calls, the
  game stops with an error that names the function.
- **Shared functions.** An optional `functions.events` at the project's root holds
  functions, and comments, only. Every scene's sheet can call them. A sheet's own function
  cannot take a shared function's name. Shared functions cannot read `scene.` variables,
  which differ from scene to scene: they take them as parameters.
- **Code.** Each scene's compiled module holds the functions it may call, shared ones
  included, so modules do not import each other.

Rejected alternatives:

- A body that starts from an empty picking: more predictable, but a function could not act
  on "the gem just collected".
- Calls written `Functions.addScore(10)`: matches `Owner.member`, but longer, and reserves a
  name.
- Recursion refused by `fennec check`: simpler, but some puzzles and grids need it.

## Consequences

- The project format gains `functions.events`, checked and formatted by `fennec check` and
  `fennec format`.
- `EventLibrary` checks the call depth; `Picking` can pick one instance for a call.
- Functions returning objects, object parameters and loops other than `for each` are left
  for later.
