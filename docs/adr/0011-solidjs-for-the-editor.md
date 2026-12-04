# ADR-0011: Build the editor UI with SolidJS

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D11 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

The editor shows many small, frequently changing values (instance positions, properties, events).

## Decision

The editor UI uses SolidJS for its fine-grained reactivity and small runtime.

## Consequences

- The SolidJS version is pinned when the editor starts in M8.
