# ADR-0062: Give objects a list of behaviors, each from a behavior type

- Status: Proposed
- Date: 2026-12-18
- Deciders: @ThFoxY (maintainer)

## Context

A behavior is ready-made logic added to an object, such as moving in eight directions or
running and jumping on platforms. M6 adds behaviors, several on one object (ROADMAP.md).
Built-in behaviors must use the same plugin API as community ones
([ADR-0018](0018-built-in-objects-are-plugins.md)), like object types
([ADR-0050](0050-object-type-plugin-api.md)) and their event members
([ADR-0055](0055-event-members-plugin-api.md)).

## Decision

- **Format.** Each `.object.json` has a `behaviors` list, empty by default:

  ```json
  "behaviors": [
    { "name": "Platform", "properties": {}, "type": "fennec.platform" }
  ]
  ```

  A behavior's `name` is PascalCase and unique within its object; `type` names a behavior
  type, in lower-case dotted words; `properties` are checked by that type, and a property
  left out takes its default value. An object has at most one behavior of each type. The
  list keeps the order it is written in.
- **Plugin API.** A `BehaviorType` is declared like an `ObjectType`: `type`, `parse`,
  `create` (adds its components to each new instance of an object that has it), optional
  `systems` (given the properties of each object that has it), and `conditions`, `actions`
  and `values` for event sheets. `createGame` takes `behaviorTypes`.
- **Order in a tick.** The keyboard is read, then the systems of the behavior types run, in
  the order of `behaviorTypes`, then the event sheet, then the game's own systems, then the
  object types' systems. Events thus see where behaviors moved instances this tick, and can
  correct it; an action that drives a behavior takes effect at the next tick. Each system
  handles instances in creation order.
- **Event sheets.** A behavior's members are written with its name between the object and
  the member: `when Fennec.Platform.isOnFloor()`, `do Fennec.Platform.setMaxSpeed(80)`,
  `Fennec.Platform.speedX()`. They pick instances like the object's own members
  ([ADR-0054](0054-picking-semantics.md)). `fennec check` reports an unknown behavior name
  and lists the object's behaviors.

Rejected:

- **Behavior members merged into the object's** (`Fennec.isOnFloor()`). Shorter, but two
  behaviors could not declare the same name, and adding a behavior could break a sheet.
- **A map by name.** Sorted keys would lose the order the user chose.
- **Running behaviors after the events.** Events would see last tick's positions and
  states, such as "on the floor", one tick late.

## Consequences

- Every object file gains `"behaviors": []`; the format stays version 1 until v0.1.0
  ([ADR-0039](0039-format-versioning-and-migrations.md)).
- One behavior of a type per object keeps its state in one component per type.
- The editor (M10) can list behaviors and their members from the same data.
