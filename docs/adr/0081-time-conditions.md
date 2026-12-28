# ADR-0081: Count time in ticks, with "every" and "only once" conditions

- Status: Proposed
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

Games need "every 5 seconds", "after 2 seconds" and "only once". Part 5 of M10 plans timers.
Logic never reads the real clock ([ADR-0041](0041-fixed-tick-rate-and-game-loop.md)), so that
replays stay exact. Without "only once", a sound tied to a contact starts again 60 times a
second.

## Decision

A provider `Time`, common to every style of scene:

- **Always** is not a condition: an event with no `when` line runs every tick. The editor offers
  "Always" and writes nothing. "Once per frame" would be the same thing, so it is not offered
  apart.
- **`Time.every(5, "s")`** is true on each tick whose number, counted from the start of the scene,
  is a multiple of the duration. The first time comes after one full wait. With
  `Time.every(5, "s", true)`, the first tick counts too.
- **`Time.after(5, "s")`** is true from that moment on. The value `Time.seconds()` gives the time
  since the start of the scene, for comparisons.
- **`Time.once()`** is true the first time the conditions before it hold, then never again in the
  scene.
- **`Time.onceEachTime()`** is true when the conditions before it start to hold, and again only
  after a tick where they did not.
- **Units:** `"frames"`, `"ms"`, `"s"`, `"min"`, `"h"`, `"days"`. A duration is a literal, turned into
  the nearest whole number of ticks when compiling. Less than one tick is an error.
- **Place of the "once" conditions.** Each is the last condition of its event, and works for the
  event as a whole, not for each instance. They are refused in functions and in events with
  `for each`.

Rejected alternatives:

- A clock per event, started when its other conditions hold: more state, and two events of
  "every second" would drift apart. A variable does it when needed.
- "Once" per instance: useful later, but it needs a memory in every instance.
- Real time: replays would differ from one machine to the next.

## Consequences

- `every`, `after` and `seconds` keep no state. The "once" conditions keep a set of event IDs,
  which joins the state hash ([ADR-0043](0043-state-hash.md)). An event that uses one needs an ID.
- Time stops when the game is paused or hidden.
- A second gem touched while the first is still touched does not count as a new time.
- If the tick rate becomes an option (question Q10), durations in seconds stay right.
