# @fennec-wge/plugins-core

Fennec's built-in object types and, later, behaviors. They use the same plugin API as
community plugins ([ADR-0018](../../docs/adr/0018-built-in-objects-are-plugins.md),
[ADR-0050](../../docs/adr/0050-object-type-plugin-api.md)).

|                       |                                                                                         |
| --------------------- | --------------------------------------------------------------------------------------- |
| Layer                 | Runtime (see [ARCHITECTURE.md](../../ARCHITECTURE.md))                                  |
| Status                | Backdrop and Active (M3); Counter and Text come in M5, behaviors in M6                  |
| Internal dependencies | `@fennec-wge/runtime`                                                                   |
| Reference             | [Object types](../../docs/reference/project-format.md#object-types), ADR-0049, ADR-0050 |

## Usage

```ts
import { CORE_OBJECT_TYPES, playAnimation } from "@fennec-wge/plugins-core";
import { createGame } from "@fennec-wge/runtime";

const game = createGame({
  data: project,
  objectTypes: CORE_OBJECT_TYPES,
  seed: 1,
});
playAnimation(game.world, entity, "run"); // from a system; does nothing if already running
```

## Source files

| File            | Role                                                                     |
| --------------- | ------------------------------------------------------------------------ |
| `backdrop.ts`   | `fennec.backdrop`: a still picture                                       |
| `active.ts`     | `fennec.active`: animations, the `Animation` component and its system    |
| `properties.ts` | Reading properties: objects, numbers, names, pictures; issues with paths |
