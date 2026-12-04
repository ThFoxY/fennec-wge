# ADR-0027: Set texture filtering per project, overridable per asset

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D27 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

Pixel art needs nearest-neighbor filtering; smooth art needs linear filtering. Some games mix both.

## Decision

Each project has a default filtering mode (smooth or pixel-perfect). Each asset may override it.

## Consequences

- Implemented in M3.
