# @fennec-wge/runtime

The deterministic core of a Fennec game: a fixed 60-tick loop, entities and components,
systems in a declared order, a seeded random generator, keyboard input, a state hash, a
headless mode, a browser host, games started from a project with object and behavior type
plugins, and collisions. The same seed and inputs always give the same game. It
runs in the browser, in the desktop player and headless in Node.js.

|                       |                                                                            |
| --------------------- | -------------------------------------------------------------------------- |
| Layer                 | Runtime (see [ARCHITECTURE.md](../../ARCHITECTURE.md))                     |
| Status                | Game loop (M2); scenes and object types (M3); behaviors and collisions (M6); record and replay (M7) |
| Internal dependencies | none                                                                       |
| Reference             | [Runtime](../../docs/reference/runtime.md), ADR-0041 to ADR-0045, ADR-0050 |

## Usage

```ts
import {
  defineComponent,
  runHeadless,
  TICK_SECONDS,
} from "@fennec-wge/runtime";

const Position = defineComponent<{ x: number }>("position");

const { hash } = runHeadless({
  seed: 42,
  setup: (game) => game.world.add(game.world.create(), Position, { x: 0 }),
  systems: [
    {
      name: "move",
      run: (game) => {
        for (const entity of game.world.query(Position)) {
          const position = game.world.get(entity, Position);
          if (position !== undefined) position.x += 30 * TICK_SECONDS;
        }
      },
    },
  ],
  ticks: 600,
});
```

`pnpm demo:headless`, from the repository root, runs a sample simulation twice with the same
seed and inputs and prints the same state hash twice.

## Source files

| File                    | Role                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `game.ts`               | `Game`: world, random generator, keyboard and tick count; `step`, `hash`             |
| `world.ts`              | Entities, component tables, `query` and `each` in creation order                     |
| `random.ts`             | Seeded random generator: xoshiro128\*\* seeded by SplitMix32                         |
| `input.ts`              | Input event types, and their check                                                   |
| `keyboard.ts`           | Keys held, pressed and released, by position or by character                         |
| `canonical-encoding.ts` | Canonical binary encoding of plain data, and `hashValue`                             |
| `sha256.ts`             | SHA-256, synchronous, with no dependency                                             |
| `fixed-timestep.ts`     | Turns real elapsed time into ticks to run, at most 5 per frame                       |
| `headless.ts`           | `runHeadless`: runs a game with no screen or clock                                   |
| `game-data.ts`          | The shape of a loaded project, as the runtime reads it                               |
| `object-type.ts`        | `ObjectType`, the plugin API of object types, and `checkObjectProperties`            |
| `scene.ts`              | `createGame`: a game from a project; scene, camera, instance, sprite components   |
| `host/browser-host.ts`  | `startBrowserHost`: animation frames and keyboard events to ticks; stops scroll keys |

Only `host/` may read the real clock or use frame APIs: `pnpm check:determinism` checks it.
