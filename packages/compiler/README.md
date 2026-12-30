# @fennec-wge/compiler

Parses event sheets written in the [Fennec event syntax](../../docs/reference/events.md)
into a syntax tree, checks it against the project and the plugins, formats it, and
generates a TypeScript or JavaScript module that runs in the runtime. Pure: it reads no file, so it runs
in Node and in the browser.

|                       |                                                                            |
| --------------------- | -------------------------------------------------------------------------- |
| Layer                 | Project (see [ARCHITECTURE.md](../../ARCHITECTURE.md))                     |
| Status                | Events, sub-events and `not` (M4); variables, expressions, `or`, `for each` and functions (M5); behavior members (M6); sections and `xor` (M10) |
| Internal dependencies | `@fennec-wge/format`, `@fennec-wge/runtime`                                |
| Reference             | [Events](../../docs/reference/events.md), ADR-0052 to ADR-0062, ADR-0073, ADR-0076, ADR-0078, ADR-0079   |

## Usage

```ts
import { compileEventSheet, createEventsCheck } from "@fennec-wge/compiler";
import { CORE_EVENT_PROVIDERS, CORE_OBJECT_TYPES } from "@fennec-wge/plugins-core";

const { code, issues } = compileEventSheet(text, {
  path: "scenes/desert/desert.events",
  objects: project.objects,
  objectTypes: CORE_OBJECT_TYPES,
  providers: CORE_EVENT_PROVIDERS,
  gameVariables: project.manifest.variables,
  sceneVariables: scene.definition.variables,
  functions: { path: "functions.events", text: sharedFunctions }, // optional
  language: "javascript", // optional: TypeScript by default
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
| `syntax-tree.ts`  | The syntax tree: sections, events, functions, conditions, `or`, `xor`, `for each`, actions, comments, with positions |
| `parse.ts`        | Text → syntax tree, with every syntax mistake at its line and column   |
| `parse-expression.ts` | Expressions, comparisons and assignments of one line               |
| `format-sheet.ts` | Syntax tree → canonical text; IDs for events that have none            |
| `check-names.ts`  | Owners, conditions, actions and arguments checked against the plugins  |
| `check-expressions.ts` | Names and types of expressions: variables, values, functions      |
| `generate.ts`     | Checked tree → readable TypeScript module                              |
| `compile.ts`      | Entry points: compile, check, and the check given to `loadProject`     |
| `object-references.ts` | Where a sheet names an object, and renaming it                    |
| `section-icons.ts` | The icons a section may have                                          |
| `issues.ts`       | Mistakes, with problem codes of the project format                     |
