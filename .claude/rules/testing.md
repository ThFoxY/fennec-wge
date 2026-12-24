---
paths:
  - "**/*.test.ts"
  - "packages/**"
  - "scripts/**"
  - "apps/*/e2e/**"
---

# Testing

## Levels

| Level                    | Tool                      | Where                        | What                                                                                              |
| ------------------------ | ------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------- |
| Unit and integration     | Vitest                    | `*.test.ts` next to the code | Logic of every package and script                                                                 |
| Golden replays (from M7) | `fennec test`             | `<project>/replays/`         | Recorded sessions must reach their recorded state hashes                                          |
| End-to-end (from M3)     | Playwright                | `apps/*/e2e/`                | The render demo on Chromium; from M8, editor flows and exported games, also on Firefox and WebKit |

## Rules

- Every change to behavior comes with a test that fails without the change.
- For a bug: first write a test that reproduces it, then fix it.
- Test behavior through the public API, not private details.
- Tests are deterministic: no real time, no real network, no `Math.random`. Use fixed
  seeds and fake clocks. A flaky test is a bug.
- Tests do not depend on the OS: build paths with `node:path`, compare with `/`
  separators, never assume CRLF or LF in inputs read from disk.
- Use temporary folders (`mkdtempSync(join(tmpdir(), "fennec-"))`) and clean them up.
- Shared fixtures and replay helpers belong in `@fennec-wge/test-utils`.
- Import test functions explicitly: `import { describe, expect, it } from "vitest";`.

## Coverage

- `pnpm test:coverage` fails below 80 % of lines, functions, branches and statements in
  `packages/*/src`. Never lower the threshold to pass.
- Coverage is a floor, not a goal. Test edge cases: empty input, limits, invalid data.

## End-to-end tests

- `pnpm test:e2e` runs them; the first time, install the browsers with
  `pnpm --filter @fennec-wge/editor exec playwright install`. The demo runs on Chromium, the
  editor on Chromium, Firefox and WebKit. CI runs them on Linux, the demo with the WebGL2
  view only: its software WebGPU is too slow and unreliable, so the WebGPU
  tests skip there and run on machines with a real GPU.
- Wait for a state the page shows (a `data-*` attribute, a text), never for a fixed time.
- A test skips only when the browser truly lacks a feature, such as WebGPU, and says so.
- Any error thrown in the page fails the test.

## Golden replays

- A golden replay is a project's `replays/<name>.replay.json`: the inputs of each tick,
  with the state hashes reached every second and at the end
  ([ADR-0064](../../docs/adr/0064-replay-files.md)). `pnpm test:replays` runs the demo's,
  in `pnpm verify` and CI.
- A changed hash fails CI. If the gameplay change is intended, run `fennec test --update`
  in the same pull request and explain why in its description.
- Scope for v0.1: identical on the same build and platform.
