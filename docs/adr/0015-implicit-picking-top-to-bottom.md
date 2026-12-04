# ADR-0015: Use implicit picking and top-to-bottom execution

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D15 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

Implicit picking is the core idea that makes event-based engines easy to learn.

## Decision

Conditions pick instances, and actions apply only to the picked instances. Events run top to bottom, once per tick.

## Consequences

- Picked instances are made visible in the editor and the debugger (v0.3).
