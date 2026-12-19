# ADR-0064: Store replays as canonical JSON files in the project's replays folder

- Status: Proposed
- Date: 2026-12-19
- Deciders: @ThFoxY (maintainer)

## Context

M7 records play sessions and replays them to the same state (ROADMAP.md). The runtime is
deterministic: the same seed, scene and input events per tick give the same state hash
([ADR-0009](0009-deterministic-runtime-with-replay.md),
[ADR-0043](0043-state-hash.md), [ADR-0045](0045-input-model.md)). A replay must be small,
readable in a diff, and travel with the game in Git, so that a change to the game that
breaks one is seen in the same pull request.

## Decision

- **Place.** A project's replays are files of its `replays/` folder, one per replay:
  `replays/<name>.replay.json`. The file name is the replay's name, lower-case letters,
  digits and hyphens. Nothing refers to a replay, so it has no ID.
- **Content.** Canonical JSON, written by `@fennec-wge/format` like every project file:

  | Key           | Value                                                                    |
  | ------------- | ------------------------------------------------------------------------ |
  | `seed`        | The random generator's seed, 0 to 2^32 − 1                               |
  | `sceneId`     | The scene the game starts in                                             |
  | `ticks`       | How many ticks it runs, 1 to 216,000 (an hour)                           |
  | `inputs`      | `{ tick, events }` for each tick that has input events, by tick          |
  | `checkpoints` | The state hash after every 60th tick, before the last tick               |
  | `hash`        | The state hash after the last tick, or `null` before it is computed      |

  Events are keyboard events as the runtime takes them: `device`, `type`, `code`, `key`
  ([ADR-0045](0045-input-model.md)). With `hash: null`, `checkpoints` is empty: a replay
  written by hand gets its hashes from `fennec test --update`
  ([ADR-0065](0065-golden-replay-workflow.md)).
- **Checks.** `fennec check` validates replays like other files: the scene exists, ticks
  are in order and inside the run, each tick has at least one event, the number of
  checkpoints matches `ticks`.
- **Format version.** Before v0.1.0, format version 1 changes in place
  ([ADR-0039](0039-format-versioning-and-migrations.md)).

Rejected alternatives:

- JSON Lines, one line per tick with input: easier to read for a long session, but a
  second text format to parse and check, for files that stay small.
- Replays outside the project: `fennec check` would not see them, and they would drift
  from the game they test.
- Only the final hash: a failing replay would say that the game changed, not when.

## Consequences

- A replay states the game's behavior: any change of gameplay changes its hashes, on
  purpose.
- A replay of an hour with constant input stays well under a megabyte; checkpoints add 64
  characters per second of play.
- Mouse and gamepad events will join the events' union when the runtime takes them.
