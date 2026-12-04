# ADR-0032: Export TypeScript sources to the workspace, built files to consumers

- Status: Proposed
- Date: 2026-12-04
- Deciders: @ThFoxY

## Context

Inside the monorepo, tests and type checks should not need a build of every dependency first. Published packages must ship JavaScript.

## Decision

Every package's `exports` has a `@fennec-wge/source` condition pointing to `src/index.ts`, then `types` and `default` pointing to `dist/`. TypeScript (`customConditions`), Vite and Vitest resolve the source condition; `tsconfig.build.json` disables it and emits `dist/` with `tsc`. Packages use NodeNext resolution and import relative files with the `.ts` extension, rewritten to `.js` at build time.

## Consequences

- `pnpm test` and `pnpm typecheck` need no build.
- `pnpm build` runs in dependency order (`pnpm -r`).
- A bundler-based build may replace `tsc` for the runtime when the size budget needs it.
