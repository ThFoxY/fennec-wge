# Runtime

`@fennec-wge/runtime` runs a game's logic. The same seed and the same inputs always give
the same game, so any session can be replayed and checked
([ADR-0009](../adr/0009-deterministic-runtime-with-replay.md)). This page is for
contributors who write built-in objects, behaviors and runtime code. Game makers will meet
the same ideas as event conditions and actions.

## Ticks and time

Game logic runs in **ticks**, 60 per second, always
([ADR-0041](../adr/0041-fixed-tick-rate-and-game-loop.md)). Game time is the tick count:
`game.tick`, or `game.seconds` for the same in seconds. Logic never reads the clock and
never sees a frame delta. Express speeds per second and multiply by `TICK_SECONDS`, never
assume 60: the tick rate will become a project option.

```ts
position.x += velocity.x * TICK_SECONDS; // velocity in pixels per second
```

In a browser, the host runs the ticks that real time calls for, at most 5 per frame. Past
that, the game slows down rather than freezing. A hidden page pauses the game, and the time
it was hidden is not caught up.

## Entities and components

A game's **world** holds entities and their components
([ADR-0044](../adr/0044-ecs-storage-and-system-order.md)).

- An **entity** is a number, from 1, given in creation order and never reused.
- A **component** is a plain data object, of a type defined once with a unique name. Use
  only numbers, strings, booleans, `null`, arrays and plain objects: the state must be
  hashable, and later saved. This is checked only when the state is hashed, so a `Map` or
  a `Date` in a component makes `game.hash()` throw.
- A **query** lists the entities that have every component type asked for, always in
  creation order, as a new array.

```ts
const Position = defineComponent<{ x: number; y: number }>("position");

const entity = game.world.create();
game.world.add(entity, Position, { x: 10, y: 20 });
for (const each of game.world.query(Position)) {
  const position = game.world.get(each, Position);
}
game.world.destroy(entity);
```

Destroying an entity removes it and its components at once. Changing the world while
going through a query's array is safe: an entity destroyed earlier in the loop is still in
the array, but `get` finds none of its components. Destroying it twice does nothing.

For a system that goes through many entities, `each` gives the components with the
entities, in the same order, with fewer lookups. An entity that loses one of the
components during the visit is skipped:

```ts
game.world.each([Position, Velocity], (entity, position, velocity) => {
  position.x += velocity.x * TICK_SECONDS;
});
```

## Systems and order

A **system** is a named step of logic. A game gets its systems once, in order. Each tick:

1. the keyboard takes the input events received since the previous tick, in order;
2. every system runs, in the order given;
3. the tick count goes up by one.

`game.keyboard` is read-only: input enters only through `step`. A system cannot call
`step` itself.

```ts
const game = new Game({
  seed: 42,
  setup: (game) => {
    /* create the first entities */
  },
  systems: [
    {
      name: "move",
      run: (game) => {
        /* … */
      },
    },
    {
      name: "collide",
      run: (game) => {
        /* … */
      },
    },
  ],
});
game.step(events);
```

## Random numbers

Every random draw goes through `game.random`, seeded by the game's seed, an integer from 0
to 4,294,967,295 ([ADR-0042](../adr/0042-xoshiro128-random-generator.md)). Never use
`Math.random`: `pnpm check:determinism` refuses it.

| Method              | Gives                                                          |
| ------------------- | -------------------------------------------------------------- |
| `nextFloat()`       | a number from 0 (included) to 1 (excluded)                     |
| `nextInt(min, max)` | an integer from `min` to `max`, both included                  |
| `nextUint32()`      | an integer from 0 to 4,294,967,295                             |
| `getState()`        | the generator's state, to save; `Random.fromState` restores it |

## Keyboard

The keyboard knows each key in two ways
([ADR-0045](../adr/0045-input-model.md)):

- by **position**: where the key is on the keyboard, named after the US QWERTY layout;
- by **character**: what the key types on the player's layout.

They differ when the player's layout is not QWERTY. On a French AZERTY keyboard, the key at
W's place types Z:

| The player presses the key printed… | Position | Character |
| ----------------------------------- | -------- | --------- |
| Z, on AZERTY                        | `KeyW`   | `z`       |
| Z, on QWERTY                        | `KeyZ`   | `z`       |
| Space, on any layout                | `Space`  | `" "`     |

Use **positions** for keys chosen for where they are, such as W, A, S and D for moving: a
WASD game then works as ZQSD on AZERTY, with no change. Use **characters** for keys chosen
for what they mean, such as F for "fire" or N for "new". The event editor offers each
as its own condition, such as `keyPressedByPosition` and `keyPressedByCharacter`, and can
wait for the key to be pressed instead of written.

| Question            | By position                   | By character                |
| ------------------- | ----------------------------- | --------------------------- |
| Is the key held?    | `isPositionDown("KeyW")`      | `isCharacterDown("z")`      |
| Pressed this tick?  | `wasPositionPressed("KeyW")`  | `wasCharacterPressed("z")`  |
| Released this tick? | `wasPositionReleased("KeyW")` | `wasCharacterReleased("z")` |

- Letters ignore Shift and case: `"Z"` and `"z"` are the same character.
- A key pressed and released within one tick still counts as pressed during that tick.
- A key keeps the character it had when pressed, until it is released. A character is
  held while any key giving it is held, such as 1 and 1 on the number pad.
- When the page loses focus or is hidden, or a Meta (Cmd) key is released, every held
  key is released. Key repeats and keys the browser cannot name are ignored.
- Mouse and gamepad come later, in the same way.

Positions are `KeyboardEvent.code` values and characters are `KeyboardEvent.key` values:
see the
[list of positions](https://developer.mozilla.org/en-US/docs/Web/API/UI_Events/Keyboard_event_code_values).

## State hash

`game.hash()` gives 64 hexadecimal digits that sum up the whole game state: the tick
count, the random generator, every entity with its components, and the held keys
([ADR-0043](../adr/0043-state-hash.md)). Equal states give equal hashes, whatever order
object keys were added in. Any difference gives another hash. Replays (M7) use it to check
that a game plays the same.

## Headless mode

`runHeadless` runs a game for a number of ticks, as fast as possible, with no screen or
clock, in Node.js or anywhere else. Inputs are given by tick number:

```ts
const { game, hash } = runHeadless({
  seed: 42,
  systems,
  ticks: 600,
  inputs: new Map([
    [30, [{ device: "keyboard", type: "down", code: "Space", key: " " }]],
  ]),
});
```

To see it work, run `pnpm demo:headless` from the repository root. It runs a sample
simulation of bouncing squares twice with the same seed and inputs, then once with
another seed, and prints the three hashes: the first two match, the third differs.

## Scenes and object types

`createGame` starts a game from a loaded project, and runs the scene's compiled
[event sheet](./events.md) ([ADR-0050](../adr/0050-object-type-plugin-api.md),
[ADR-0054](../adr/0054-picking-semantics.md)):

```ts
import {
  CORE_BEHAVIOR_TYPES,
  CORE_EVENT_PROVIDERS,
  CORE_OBJECT_TYPES,
} from "@fennec-wge/plugins-core";

const game = createGame({
  data: project,
  objectTypes: CORE_OBJECT_TYPES,
  behaviorTypes: CORE_BEHAVIOR_TYPES, // Solid, 8-direction, platform
  providers: CORE_EVENT_PROVIDERS, // Keyboard, Scene
  events: createEventSystem, // exported by the compiled event sheet; optional
  seed: 1,
});
```

It checks every object's properties with its type, and each behavior's with its behavior
type, and throws a `GameDataError` listing
all the errors at once. Then it creates one entity for the scene (the first scene, or
`sceneId`), and one entity per instance, in the scene file's order. Each instance has:

| Component       | Holds                                                     |
| --------------- | --------------------------------------------------------- |
| `Position`      | `x`, `y`: the top-left corner, in game pixels             |
| `SceneInstance` | the instance's `id`, its `objectId` and its `layer` index |
| `Variables`     | its object's variables, with the instance's own values; only if the object declares some |
| `Size`          | the instance's own `width` and `height`, and whether its picture repeats; only if it has a size |
| (its type's)    | whatever the object type adds, such as a `Sprite` to draw |

A `Sprite` is the image an entity shows: its `image` path, the `cell` of the image's grid
(`null` for a plain image) and `flipX`. It is game state, set by object types and read by
the [renderer](./renderer.md). A `Label` is text to draw: `text`, `size` and `color`.

The scene entity has a `Scene` (its `id`, `width`, `height`, `backgroundColor` and
`layersFollowCamera`), the scene's `Variables`, and a
`Camera`: the point at the center of the screen, which starts at the center of the
project's resolution. Move the camera to scroll; `sceneEntity(world)` finds it. One more entity, marked
`GameVariablesHolder`, holds the game's `Variables`; `gameVariablesEntity(world)` finds it.
Variables are game state, in the state hash
([ADR-0056](../adr/0056-typed-variables-in-three-scopes.md)). Each tick runs the systems
of the behavior types first, in the order of `behaviorTypes`, then the event sheet, then
the systems given in `systems`, then the systems of the object types.

An **object type** is a plugin: `{ type, parse, create, resize?, systems?, conditions?, actions?, values? }`.
`parse` checks an object's properties and returns them typed, or a list of issues; `create`
adds the components of a new instance; `resize` says how a sprite fills the size of an
instance, `"repeat"` or `"stretch"`, and without it instances have no size of their own
([ADR-0071](../adr/0071-size-and-variables-per-instance.md)); `systems` gives the systems that run each tick for
every object of the type; `conditions`, `actions` and `values` are what event sheets may use on its
instances. `checkObjectProperties` runs `parse` for `fennec check`, so property
errors show at their file and line. The built-in types are in `@fennec-wge/plugins-core`;
see the [project format](./project-format.md#object-types) for their properties.

A **behavior type** is a plugin of the same shape, `{ type, parse, create, systems?,
conditions?, actions?, values? }`, for the [behaviors](./project-format.md#behaviors) an
object lists ([ADR-0062](../adr/0062-behaviors-on-objects.md)). `create` runs for each
instance after its object type's, once per behavior; event sheets reach its members
through the behavior's name.

## Collisions

An instance's collision rectangle is the picture its `Sprite` shows, at its `Position`
([ADR-0061](../adr/0061-image-rectangle-collisions.md)): a grid cell's size, or the
`width` and `height` that `loadProject` read from a plain image's header. An instance with a
`Size` has that size instead. Instances without
a sprite have none.

| Function                                   | Gives                                                                 |
| ------------------------------------------ | --------------------------------------------------------------------- |
| `rectangleOf(world, entity)`               | its `Rectangle` (`x`, `y`, `width`, `height`), or undefined           |
| `overlaps(a, b)`                           | whether two rectangles overlap; touching edges do not count           |
| `new SpatialGrid(world, entities)`         | a grid of 64-pixel cells; `search(rectangle)` lists the entities near it, in creation order |
| `overlappingPairs(world, owners, others)`  | each overlapping pair, in creation order, for a pair condition        |

A **pair condition** (`PairCondition`) tests instances of two objects at once: `pairs(game,
owners, others, args)` gives the pairs that match, and the event keeps the instances of
both sides, as `collidesWith` does.

## Conditions and actions

Plugins declare conditions and actions as data
([ADR-0055](../adr/0055-event-members-plugin-api.md)): a `description`, `parameters`
(each with a camelCase `name`, a `type` of `number`, `string`, `boolean` or `object`, a
description and, for strings, optional `choices`), and the logic. An `object` parameter
gets the picked instances of the object named, as an array of entities. A string parameter
with `keysOf: "animations"` accepts the keys of that property of the object
([ADR-0074](../adr/0074-names-events-take-from-objects.md)).

| Kind                | Declared in                       | Logic                                |
| ------------------- | --------------------------------- | ------------------------------------ |
| `InstanceCondition` | an object type's `conditions`     | `test(game, entity, args) → boolean` |
| `InstanceAction`    | an object type's `actions`        | `run(game, entity, args)`            |
| `GlobalCondition`   | an `EventProvider`'s `conditions` | `test(game, args) → boolean`         |
| `GlobalAction`      | an `EventProvider`'s `actions`    | `run(game, args)`                    |
| `InstanceValue`     | an object type's `values`         | `get(game, entity, args) → value`    |
| `GlobalValue`       | an `EventProvider`'s `values`     | `get(game, args) → value`            |
| `PairCondition`     | an object type's `conditions`     | `pairs(game, owners, others, args)`  |

A value also declares what it `returns`: `number`, `string` or `boolean`
([ADR-0057](../adr/0057-expressions-in-event-sheets.md)).

An `EventProvider` has a PascalCase `name`, such as `Keyboard`. A compiled event sheet
looks its members up once, through `EventLibrary`, and runs them each tick with `Picking`,
which holds the instances each event has picked; an instance destroyed during a tick
leaves every picking at once.

- `picking.any(branches)` runs the tests of an `or` group, each from the same picking,
  and keeps the union of the instances they picked, in creation order.
- `picking.exactlyOne(branches, objectId)` does the same for an `xor` group: it keeps the
  instances of the object that exactly one test picked. Without an object, it holds when
  exactly one test does.
- `picking.eachInstance(objectId)` gives one picking per picked instance, for a
  `for each` loop, skipping instances destroyed meanwhile.
- `picking.only(objectId, entity)` is the picking a function gets when it is called for
  one instance.
- `library.checkDepth(depth, name)` throws an `EventSheetError` when event functions call
  each other more than `MAX_CALL_DEPTH` (64) deep.

A module compiled for other plugins
throws an `EventSheetError` when the game starts.

## Record and replay

A replay is a game's seed, scene and input events per tick, with the state hashes it
reached ([ADR-0064](../adr/0064-replay-files.md)). `ReplayRecorder` records a game from its
first tick: give it each tick's events after the tick runs, then `finish()` gives the
`Replay`, with a checkpoint hash every `REPLAY_CHECKPOINT_TICKS` (60) ticks before the last
tick, and the final hash.

```ts
const recorder = new ReplayRecorder(game, { seed: 1, sceneId });
game.step(events);
recorder.record(events);
const replay = recorder.finish();

// Later, on a new game made with the replay's seed and scene:
const { divergedAt } = runReplay(newGame, replay); // undefined: every hash matches
```

`runReplay` plays a replay's events and gives the replay as this game ran it, with
`divergedAt`, the first tick after which the state differs: a checkpoint's tick, or the
last tick. [`fennec test`](./cli.md#fennec-test) uses it on every replay of a project.

## Browser host

`startBrowserHost({ game, onTick, onFrame })` runs a game in a browser: it turns animation
frames into ticks and keyboard events into input events. `onTick` is called after each
tick a frame may draw, so the renderer can keep the last two states: when a frame runs
several ticks to catch up, only after its last two. `onFrame` receives, after each frame,
how far the game is toward its next tick, from 0 to 1, for the
[renderer](./renderer.md) to draw between those states. The `window` option gives
another window to listen to, such as the page around a frame. `onStep` receives each
tick's input events, to record a replay; `inputs`, input events by tick number, plays a
replay instead of the keyboard, which is then ignored. The host is the only
runtime code that reads real time, in `packages/runtime/src/host/`.

While no other element of the page has focus, the host stops the arrow keys, Space, Page
Up, Page Down, Home and End from scrolling the page
([ADR-0051](../adr/0051-game-screen-fit-and-scroll-keys.md)). `SCROLL_KEYS` lists them.
Keys sent to the page itself or to a canvas go to the game; a focused text field,
button, link or other element keeps them. Other keys keep their effect, so browser
shortcuts still work. The game reads every key either way.
