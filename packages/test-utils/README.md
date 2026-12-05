# @fennec-wge/test-utils

Shared fixtures and helpers for the tests of other Fennec packages. Internal: other packages
may only list it in `devDependencies`.

|                       |                                                                   |
| --------------------- | ----------------------------------------------------------------- |
| Layer                 | Support (dev-only) (see [ARCHITECTURE.md](../../ARCHITECTURE.md)) |
| Status                | Fixture projects (M1); replay helpers come in M7                  |
| Internal dependencies | none                                                              |

## Fixture projects

`fixtures/projects/<name>/` holds real project folders, in canonical form:

- `sample`: a small platformer with 4 objects, 2 scenes, 6 instances and an event sheet.

```ts
import { copyFixtureProject, readFixtureProject } from "@fennec-wge/test-utils";

const files = readFixtureProject("sample"); // Map of "objects/coin.object.json" → text
copyFixtureProject("sample", temporaryFolder); // for tests that change files on disk
```

Fixtures are excluded from Biome: their bytes are the canonical form under test. Change them
only through `fennec format` or with the format's rules.
