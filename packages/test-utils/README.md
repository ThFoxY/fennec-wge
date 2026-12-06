# @fennec-wge/test-utils

Shared fixtures and helpers for the tests of other Fennec packages. Internal: other packages
may only list it in `devDependencies`.

|                       |                                                                   |
| --------------------- | ----------------------------------------------------------------- |
| Layer                 | Support (dev-only) (see [ARCHITECTURE.md](../../ARCHITECTURE.md)) |
| Status                | Fixture projects (M1), sample simulation (M2); replays come in M7 |
| Internal dependencies | `@fennec-wge/runtime`                                             |

## Fixture projects

`fixtures/projects/<name>/` holds real project folders, in canonical form:

- `sample`: a small platformer with 4 objects, 2 scenes, 6 instances, an event sheet, and
  6 images with their settings files (a sprite sheet, a tileset and single images).
  `readFolderFiles` lists images with empty text; `withoutImages` drops them.

```ts
import { copyFixtureProject, readFixtureProject } from "@fennec-wge/test-utils";

const files = readFixtureProject("sample"); // Map of "objects/coin.object.json" → text
copyFixtureProject("sample", temporaryFolder); // for tests that change files on disk
```

Fixtures are excluded from Biome: their bytes are the canonical form under test. Change them
only through `fennec format` or with the format's rules.

## Sample simulation

`bouncing-simulation.ts` is a small game for runtime tests: squares bounce in an arena, live
for a random time and are replaced. The arrow keys push them (by position) and N adds one
(by character), from a scripted input.

```ts
import { runBouncingSimulation } from "@fennec-wge/test-utils";

const { game, hash } = runBouncingSimulation(42); // 600 ticks, scripted input
```

`pnpm demo:headless` (`headless-demo.ts`) runs it twice with seed 42 and once with seed 7,
and prints the three state hashes: M2's acceptance test.
