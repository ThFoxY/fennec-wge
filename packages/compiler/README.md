# @fennec-wge/compiler

Parses event sheets written in the [Fennec event syntax](../../docs/reference/events.md)
into a syntax tree, checks it against the project and the plugins, formats it, and
generates a TypeScript module that runs in the runtime. Pure: it reads no file, so it runs
in Node and in the browser.

|                       |                                                                            |
| --------------------- | -------------------------------------------------------------------------- |
| Layer                 | Project (see [ARCHITECTURE.md](../../ARCHITECTURE.md))                     |
| Status                | Events with conditions, actions, sub-events, `not` and literal values (M4) |
| Internal dependencies | `@fennec-wge/format`, `@fennec-wge/runtime`                                |
| Reference             | [Events](../../docs/reference/events.md), ADR-0052 to ADR-0055             |

## Usage

```ts
import { compileEventSheet, createEventsCheck } from "@fennec-wge/compiler";
import { CORE_EVENT_PROVIDERS, CORE_OBJECT_TYPES } from "@fennec-wge/plugins-core";

const { code, issues } = compileEventSheet(text, {
  path: "scenes/desert/desert.events",
  objects: project.objects,
  objectTypes: CORE_OBJECT_TYPES,
  providers: CORE_EVENT_PROVIDERS,
});
// code: a module exporting createEventSystem, or undefined; issues: line, column, message

// For loadProject: checks every sheet, and gives fennec format its canonical text.
const checkEvents = createEventsCheck({
  objectTypes: CORE_OBJECT_TYPES,
  providers: CORE_EVENT_PROVIDERS,
});
```

## Source files

| File              | Role                                                                   |
| ----------------- | ---------------------------------------------------------------------- |
| `syntax-tree.ts`  | The syntax tree: events, conditions, actions, comments, with positions |
| `parse.ts`        | Text → syntax tree, with every syntax mistake at its line and column   |
| `format-sheet.ts` | Syntax tree → canonical text; IDs for events that have none            |
| `check-names.ts`  | Owners, conditions, actions and arguments checked against the plugins  |
| `generate.ts`     | Checked tree → readable TypeScript module                              |
| `compile.ts`      | Entry points: compile, check, and the check given to `loadProject`     |
| `issues.ts`       | Mistakes, with problem codes of the project format                     |
