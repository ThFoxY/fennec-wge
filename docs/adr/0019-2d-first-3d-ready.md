# ADR-0019: Build 2D first, keep the architecture ready for 3D

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D19 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

Jams are mostly 2D, and 3D would multiply the scope.

## Decision

v0.1 to v0.3 are 2D only. The renderer interface and runtime avoid assumptions that would block a 3D backend later.

## Consequences

- The 3D backend is chosen by a future ADR.
