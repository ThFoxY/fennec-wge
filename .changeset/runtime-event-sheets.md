---
"@fennec-wge/runtime": minor
---

Run compiled event sheets. Object types may declare `conditions` and `actions`, and event providers (`EventProvider`) declare global ones, all as data with typed parameters. `createGame` takes `providers` and `events`; the event sheet runs first in each tick, with implicit picking (`EventLibrary`, `Picking`). A module compiled for other plugins throws an `EventSheetError` when the game starts.
