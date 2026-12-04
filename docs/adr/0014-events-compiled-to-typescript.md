# ADR-0014: Compile events to TypeScript

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D14 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

Interpreting events at runtime is slower and harder to debug.

## Decision

Event sheets are parsed, validated and compiled to a TypeScript module bundled with the runtime. Native compilation may come later.

## Consequences

- Generated code must be readable, so it can be debugged with standard browser tools.
