# ADR-0010: Write everything in strict TypeScript

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D10 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

The web stack runs everywhere, and strong typing helps both humans and AI agents.

## Decision

All code is TypeScript with `strict` and extra checks (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and others, see `tsconfig.base.json`). Only erasable syntax is used, so Node.js can run sources directly.

## Consequences

- No enums, namespaces or parameter properties.
- Type errors fail CI.
