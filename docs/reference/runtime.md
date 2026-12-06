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
    { name: "move", run: (game) => { /* … */ } },
    { name: "collide", run: (game) => { /* … */ } },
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
for what they mean, such as F for "fire" or N for "new". The event editor will offer each
as its own condition: "When key Z is pressed (position)" and "When key Z is pressed
(character)".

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
  inputs: new Map([[30, [{ device: "keyboard", type: "down", code: "Space", key: " " }]]]),
});
```

To see it work, run `pnpm demo:headless` from the repository root. It runs a sample
simulation of bouncing squares twice with the same seed and inputs, then once with
another seed, and prints the three hashes: the first two match, the third differs.

## Browser host

`startBrowserHost({ game, onFrame })` runs a game in a browser: it turns animation frames
into ticks and keyboard events into input events. `onFrame` receives, after each frame,
how far the game is toward its next tick, from 0 to 1, for the renderer (M3) to draw
between the last two states. It is the only runtime code that reads real time, in
`packages/runtime/src/host/`.
