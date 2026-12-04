# ADR-0022: Use pnpm, Vite, Biome, Vitest, Playwright, Valibot, Changesets, Lefthook, VitePress and GitHub Actions

- Status: Proposed
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D22 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

The repository needs fast, standard tooling with few dependencies.

## Decision

Tooling as set up in M0: pnpm workspaces, TypeScript 7, Vite, Biome (lint and format), Vitest (unit and integration tests), Playwright (end-to-end tests, from M8), Valibot (schemas, from M1), Changesets (versioning and changelog), Lefthook (Git hooks), VitePress (docs site), GitHub Actions (CI). Exact versions are pinned in `package.json` and the lockfile.

## Consequences

- Status stays Proposed until the maintainer confirms it at the end of M0.
- Dependabot proposes updates weekly.
