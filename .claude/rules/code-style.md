---
paths:
  - "**/*.ts"
  - "**/*.tsx"
---

# Code style

Biome formats and lints everything (`pnpm format`). These rules cover what a formatter cannot.

## TypeScript

- Strict mode with extra checks is on (`tsconfig.base.json`). Do not turn checks off.
- **Erasable syntax only**: no `enum`, `namespace`, parameter properties or `<T>x` casts.
  Use `as const` objects or string literal unions instead of enums.
- Use `import type` / `export type` for types (Biome enforces it).
- Relative imports include the `.ts` extension: `import { tick } from "./loop.ts";`.
- Import other packages by name (`@fennec-wge/format`), never by relative path.
- Prefer `readonly` properties and `ReadonlyArray` in public types.
- No `any`. Use `unknown` and narrow it. Validate external data with Valibot schemas.
- Avoid classes for plain data; use interfaces and functions. Classes are fine for objects
  with lifecycle and private state.
- No default exports. Name every export.

## Naming

| Kind                        | Style                        | Example                  |
| --------------------------- | ---------------------------- | ------------------------ |
| Files and folders           | kebab-case                   | `fixed-timestep.ts`      |
| Types, interfaces, classes  | PascalCase                   | `SceneInstance`          |
| Functions, variables        | camelCase                    | `createWorld`            |
| Constants that never change | UPPER_SNAKE_CASE             | `DEFAULT_TICK_RATE`      |
| Test files                  | next to the code, `.test.ts` | `fixed-timestep.test.ts` |

Names are full English words: `instance`, not `inst`; `position`, not `pos`.

## Modules

- One clear responsibility per file. Split a file when it passes about 300 lines.
- Each package exposes its public API from `src/index.ts` only. Everything else is
  internal.
- No side effects at import time (`"sideEffects": false`).

## Errors

- Throw `Error` subclasses with a clear message saying what failed and how to fix it.
- Errors shown to users (CLI, editor) name the file and, when possible, the line.
- Never swallow an error silently. If you catch it, handle it or re-throw it with context.

## Comments

- Write comments for **why**, not **what**. Every exported symbol has a short TSDoc
  comment.
- A suppression (`biome-ignore`, `@ts-expect-error`) always carries a reason on the same
  line.
- No commented-out code, no `TODO` without an issue link.

## Dependencies

- Ask before adding a runtime dependency. Prefer the platform and small, typed, maintained
  packages. Pin exact versions; Dependabot proposes updates.
