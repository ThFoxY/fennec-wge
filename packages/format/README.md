# @fennec-wge/format

The Fennec game project format: schemas, a strict JSON parser, the canonical serializer,
migrations, and loading, checking, saving and formatting a project. The game project is the
shared contract between the editor, the CLI, the compiler and the runtime.

|                       |                                                                          |
| --------------------- | ------------------------------------------------------------------------ |
| Layer                 | Project (see [ARCHITECTURE.md](../../ARCHITECTURE.md))                   |
| Status                | Format version 1, draft until v0.1.0 (M1)                                |
| Internal dependencies | none                                                                     |
| External dependencies | [Valibot](https://valibot.dev) (schemas)                                 |
| Reference             | [Project format](../../docs/reference/project-format.md), ADRs 0036–0040 |

## Usage

The package never touches the disk: files are a map of relative paths (with `/`) to text,
so it runs in Node.js and in the browser.

```ts
import { formatProblem, loadProject, saveProject } from "@fennec-wge/format";

const { project, problems } = loadProject(files); // files: Map<string, string>
for (const problem of problems) console.log(formatProblem(problem));
if (project !== undefined) {
  const saved = saveProject(project, files); // canonical text, same bytes as files if unchanged
}
```

- `loadProject` parses, migrates, validates and checks; it returns problems instead of
  throwing.
- `saveProject` writes canonical files; `formatProject` plans what `fennec format` changes.
- `createId` makes a new random ID for a new entity.
- Replays in `replays/` load into `project.replays`, checked by `ReplayDefinitionSchema`
  ([ADR-0064](../../docs/adr/0064-replay-files.md)).
- Images are listed in the file map with any text; each needs a settings file beside it
  ([ADR-0048](../../docs/adr/0048-image-settings-files.md)). The `imageHeaders` option
  gives their first bytes (`IMAGE_HEADER_BYTES`), from which `readImageSize` reads each
  plain image's size for collisions ([ADR-0061](../../docs/adr/0061-image-rectangle-collisions.md)).
- The `checkProperties` option checks object properties with plugins, such as
  `checkObjectProperties` from `@fennec-wge/runtime`, without this package depending on
  them.
