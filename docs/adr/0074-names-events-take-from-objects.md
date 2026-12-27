# ADR-0074: Rename variables and animations in events, and check animation names

- Status: Proposed
- Date: 2026-12-27
- Deciders: @ThFoxY (maintainer)

## Context

The editor changes the animations, behaviors and variables of an object, and the variables of
scenes and of the game (M10, part 2). Event sheets name variables and animations, as they name
objects ([ADR-0073](0073-rename-objects-in-event-sheets.md)). The compiler checks the names of
variables, but not of animations: `playAnimation("rnu")` stops the game when it runs. An
animation removed in the editor would do the same, long after the edit.

## Decision

- **A string parameter may say where its values come from.** `keysOf: "animations"` accepts the
  keys of the object's `animations` property. It is data, as the rest of a parameter
  ([ADR-0055](0055-event-members-plugin-api.md)). `playAnimation` and `animationIs` have it.
- **The compiler checks strings written in the sheet** against these keys, with their line. A
  string that is computed is still checked by the game, when it runs.
- **Renaming a variable or an animation renames it in the events**, as for an object. The names
  of one edit change together, so two can be exchanged. Instances that have their own value for
  a variable keep it.
- **Removing what events use is refused** by the check that follows each edit, with the file
  and the line.
- **A name removed and given to another in the same edit is refused**: the events that use the
  removed one would take the other without a word. Two edits, one after the other, are clear.
- **An instance loses its own value** when the variable is removed, or gets another type.
- **Behaviors keep the name of their type**, such as `Platform`: an object has at most one of
  each type, so the name says enough.

Rejected alternatives:

- A list of names given by each plugin's code: the editor needs data to fill its menus, and
  the property holds the names already.
- A new parameter type, `animation`: the compiler would know what an Active is.

## Consequences

- `fennec check` reports a misspelled animation, in projects it accepted before. Those games
  stopped when the event ran.
- The event editor can offer the animations of an object in a menu.
- The name of an animation that an event computes, or gives to a function of the sheet, does
  not follow a new name: the game stops when it plays it. The dialog says so.
- Variables and animations are part of the state by name, so a replay recorded before a new name
  reaches other hashes, and `fennec test` reports it though the game plays the same:
  `fennec test --update` records them again.
- Disabled events are renamed too, but not checked: one may still name a removed animation.
