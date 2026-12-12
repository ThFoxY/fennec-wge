# ADR-0054: Pick instances per object, per event, with sub-events inheriting the picking

- Status: Proposed
- Date: 2026-12-12
- Deciders: @ThFoxY

## Context

[ADR-0015](0015-implicit-picking-top-to-bottom.md) sets implicit picking and
top-to-bottom execution. M4 needs the exact rules, so the compiler, the runtime and the
future debugger agree, and so replays stay identical
([ADR-0009](0009-deterministic-runtime-with-replay.md)).

## Decision

- **When.** The event sheet runs once per tick, after the input of the tick and before the
  game's other systems and the object types' systems. Events run top to bottom.
- **Picking.** Each event starts with nothing picked. An object that no condition of the
  event has picked stands for all its instances.
- **Conditions,** in order:
  - A condition on an object keeps the picked instances it is true for.
  - With `not`, it keeps the instances it is false for.
  - A global condition, such as a key being held, tests the game once.
  - When a condition leaves no instance, or a global one is false, the event stops: its
    later conditions, its actions and its sub-events do not run.
  - A condition on an object with no instance stops the event, with or without `not`.
- **Actions** run in order. An action on an object runs once for each of its picked
  instances, in creation order. A global action runs once.
- **Sub-events** run after their event's actions, only when the event's conditions held.
  Each starts from a copy of its parent's picking: what it picks never changes its
  parent's or its siblings' picking.
- Instances are those alive at the start of the tick. M4 has no action that creates or
  destroys one.

Rejected alternatives:

- Picking shared across events of a tick: the order of events would change what each one
  sees, which is hard to follow.
- `not` on an object with no instance counting as true: "no enemy is near" would then
  run its actions on nothing. A dedicated condition (M5+) will express "there is none".

## Consequences

- The runtime's `Picking` class holds the picked lists. Generated code calls `filter` and
  `act` on it, so the debugger (v0.3) can show what each event picked.
- Picking is per object; families of objects and "for each" loops (M5) extend it.
- The list of each object's instances is built when an event first needs it in a tick,
  which is the start of the tick while no action creates or destroys instances. M5, which
  adds those actions, decides when the list is taken and whether it is kept between ticks
  (about 0.3 ms per tick at 3,000 instances today).
