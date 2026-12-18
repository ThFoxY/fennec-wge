# @fennec-wge/plugins-core

Fennec's built-in object types, their conditions and actions for event sheets, the
`Keyboard` and `Scene` providers, and the Solid, 8-direction and platform behaviors. They
use the same plugin API as community plugins
([ADR-0018](../../docs/adr/0018-built-in-objects-are-plugins.md),
[ADR-0050](../../docs/adr/0050-object-type-plugin-api.md),
[ADR-0055](../../docs/adr/0055-event-members-plugin-api.md),
[ADR-0062](../../docs/adr/0062-behaviors-on-objects.md),
[ADR-0063](../../docs/adr/0063-solid-eight-direction-and-platform-movement.md)).

|                       |                                                                                                                                               |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Layer                 | Runtime (see [ARCHITECTURE.md](../../ARCHITECTURE.md))                                                                                        |
| Status                | Backdrop and Active (M3), their event members (M4), Text and Counter (M5), behaviors and `collidesWith` (M6)                                  |
| Internal dependencies | `@fennec-wge/runtime`                                                                                                                         |
| Reference             | [Object types](../../docs/reference/project-format.md#object-types), [events](../../docs/reference/events.md#built-in-conditions-and-actions) |

## Usage

```ts
import {
  CORE_BEHAVIOR_TYPES,
  CORE_EVENT_PROVIDERS,
  CORE_OBJECT_TYPES,
  playAnimation,
} from "@fennec-wge/plugins-core";
import { createGame } from "@fennec-wge/runtime";

const game = createGame({
  data: project,
  objectTypes: CORE_OBJECT_TYPES,
  behaviorTypes: CORE_BEHAVIOR_TYPES,
  providers: CORE_EVENT_PROVIDERS,
  events: createEventSystem, // from a compiled event sheet
  seed: 1,
});
playAnimation(game.world, entity, "run"); // from a system; does nothing if already running
```

## Source files

| File                 | Role                                                                     |
| -------------------- | ------------------------------------------------------------------------ |
| `backdrop.ts`        | `fennec.backdrop`: a still picture                                       |
| `active.ts`          | `fennec.active`: animations, the `Animation` component and its system    |
| `text.ts`            | `fennec.text` and `fennec.counter`: text on screen, through `Label`      |
| `properties.ts`      | Reading properties: objects, numbers, names, pictures; issues with paths |
| `position-events.ts` | Members every built-in object shares: position, `isNear`, `collidesWith`, `destroy` |
| `solid-movement.ts`  | `fennec.solid`, and moving an instance without crossing solids           |
| `character-behaviors.ts` | `fennec.eight-direction` and `fennec.platform`                       |
| `keyboard-events.ts` | The `Keyboard` provider: keys by position or by character                |
| `scene-events.ts`    | The `Scene` provider                                                     |
| `parameters.ts`      | Short ways to declare parameters                                         |
