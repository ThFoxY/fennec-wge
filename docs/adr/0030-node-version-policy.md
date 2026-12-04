# ADR-0030: Target the active Node.js LTS, support the previous LTS

- Status: Accepted
- Date: 2026-12-04
- Deciders: @ThFoxY

## Context

Contributors need Node.js. In December 2026 the active LTS is Node.js 26; Node.js 24 is in maintenance.

## Decision

`.nvmrc` pins Node.js 26. `engines` accepts `>=24`. CI runs on Node.js 26 on all three OSes, and on Node.js 24 on Linux. Repository scripts run as TypeScript directly through Node.js type stripping, with no extra runner.

## Consequences

- When a new LTS becomes active, `.nvmrc` and CI move to it, and the oldest supported version is dropped.
