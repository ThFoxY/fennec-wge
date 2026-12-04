# ADR-0009: Make the runtime deterministic, with record and replay

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D09 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

Bugs that happen once in five runs are hard to fix, and gameplay regressions are hard to catch.

## Decision

Game logic runs at a fixed timestep, with one seeded random generator, no wall clock, a stable processing order and ECS-style data. The runtime records each tick's inputs and replays them to the same final state hash. For v0.1, identity is guaranteed on the same build and platform.

## Consequences

- `Math.random`, `Date.now` and `performance.now` are banned in logic code; `scripts/check-determinism.ts` enforces it.
- Golden replays run in CI from M7.
- Cross-browser identity is a later goal.
