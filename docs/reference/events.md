# Events

Game logic in Fennec is a list of **events**. Each event has **conditions** and
**actions**: when its conditions are true, its actions run. Each scene has one event sheet,
`scenes/<name>/<name>.events`, a text file you can read, write and merge in Git. The
visual event editor (M10) shows the same list.

Decisions: [ADR-0052](../adr/0052-event-text-syntax.md) (syntax),
[ADR-0053](../adr/0053-syntax-tree-and-generated-code.md) (compiled code),
[ADR-0054](../adr/0054-picking-semantics.md) (picking),
[ADR-0055](../adr/0055-event-members-plugin-api.md) (conditions and actions of plugins).

## An example

```text
# The fennec walks right with the arrow key.
event k3x9w2a7p1qd "Walk right"
  when Keyboard.keyHeldByPosition("ArrowRight")
  do Fennec.moveAtSpeed(90, 0)
  do Fennec.playAnimation("run")

  # Only the fennecs that still face left turn round.
  event q8m2c5v0b7ne
    when Fennec.isFlipped()
    do Fennec.setFlipped(false)
```

## Syntax

| Line                               | Meaning                                                                    |
| ---------------------------------- | -------------------------------------------------------------------------- |
| `event [id] ["name"]`              | Starts an event. The ID and the name are optional.                         |
| `disabled event [id] ["name"]`     | An event that does not run, with its sub-events. Its names are not checked |
| `when Owner.condition(values)`     | A condition of the event above                                             |
| `when not Owner.condition(values)` | The opposite condition                                                     |
| `do Owner.action(values)`          | An action of the event above                                               |
| `# text`                           | A comment, on its own line                                                 |

- **Indentation:** two spaces per level, never tabs. Conditions and actions are indented
  two spaces under their event; a sub-event too, and its own lines two more.
- **Order:** an event lists its conditions, then its actions, then its sub-events.
- **Owner:** an object's name, such as `Fennec`, or a built-in such as `Keyboard`. Write a
  name that is not a single word in quotes: `"Big coin".moveBy(1, 0)`. An object cannot
  have a built-in's name in event sheets.
- **Values:** numbers (`90`, `-0.5`, `1e3`), strings in double quotes (`"run"`, with `\"`
  for a quote, `\\` for a backslash and `\n` for a new line), `true` and `false`. Values
  that compute something, and variables, come in M5.
- **Comments** belong to the line that comes after them: `fennec format` indents them like
  it, so a comment under the last action of an event moves above the next event.
- **IDs:** each event gets a stable 12-character ID. Leave it out when you write an event
  by hand: `fennec format` adds it. Never copy an ID to another event.

`fennec check` reports every mistake at its line and column; `fennec format` writes the
canonical form: spacing, number and string spelling, and at most one blank line in a row.

`fennec check` knows each value's type, but not every meaning of a string yet: a
misspelled animation name in `playAnimation` stops the game when the action runs, and a
misspelled key code is never held.

## How events run

- The event sheet runs once per tick (60 times per second), top to bottom, after the
  keyboard is read and before objects animate.
- **Picking.** A condition on an object picks the instances it is true for, and the next
  conditions choose among those. Actions on that object then run on the picked instances
  only. An object no condition has picked stands for all its instances.
- **Stopping.** When a condition picks no instance, or a condition such as a key being
  held is false, the event stops: its later conditions, its actions and its sub-events do
  not run. A condition on an object that has no instance stops the event too, even with
  `not`.
- **Sub-events** run after their event's actions, only when its conditions held. They
  start from their event's picking and can narrow it; that never changes their event's
  picking.

## Built-in conditions and actions

### Keyboard

Positions are `KeyboardEvent.code` values, such as `"ArrowUp"`, `"Space"` or `"KeyW"`: the
key at the place of W on a QWERTY keyboard, which is Z on an AZERTY keyboard. Characters
are what a key types, such as `"w"`; upper and lower case are the same.

| Condition                           | True when                                          |
| ----------------------------------- | -------------------------------------------------- |
| `keyHeldByPosition(code)`           | the key at this position is held down              |
| `keyPressedByPosition(code)`        | the key at this position was pressed in this tick  |
| `keyReleasedByPosition(code)`       | the key at this position was released in this tick |
| `keyHeldByCharacter(character)`     | a key typing this character is held down           |
| `keyPressedByCharacter(character)`  | such a key was pressed in this tick                |
| `keyReleasedByCharacter(character)` | such a key was released in this tick               |

### Scene

| Condition       | True when                     |
| --------------- | ----------------------------- |
| `justStarted()` | during the scene's first tick |

### Every object

Positions are in scene pixels, from the top-left corner of the scene to the top-left
corner of the instance.

| Condition                   | True when                                                                               |
| --------------------------- | --------------------------------------------------------------------------------------- |
| `compareX(operator, value)` | the instance's x compares with the value: `"="`, `"!="`, `"<"`, `"<="`, `">"` or `">="` |
| `compareY(operator, value)` | the same, for y                                                                         |

| Action                           | Does                                                                          |
| -------------------------------- | ----------------------------------------------------------------------------- |
| `setPosition(x, y)`              | puts the instance at this position                                            |
| `moveBy(x, y)`                   | moves it by this distance, once                                               |
| `moveAtSpeed(x, y)`              | moves it at this speed, in pixels per second, for one tick: run it every tick |
| `keepInScene(width, height)`     | moves it back inside the scene, given its size                                |
| `centerCamera(offsetX, offsetY)` | centers the camera on its position plus the offset: half its size centers it  |

### Active

Besides the members of every object:

| Condition             | True when                                                |
| --------------------- | -------------------------------------------------------- |
| `isFlipped()`         | the instance is mirrored left to right                   |
| `animationIs(name)`   | this animation is playing                                |
| `animationFinished()` | an animation that does not loop has shown its last frame |

| Action                | Does                                                              |
| --------------------- | ----------------------------------------------------------------- |
| `playAnimation(name)` | plays the animation from its first frame, unless it already plays |
| `setFlipped(flipped)` | mirrors the instance (`true`) or shows it the right way (`false`) |

## Compiled code

Each event sheet compiles to a TypeScript module that exports `createEventSystem`: one
block per event, one `if` for its conditions, one line per action, and a comment with the
event's line in the sheet. Give it to `createGame` with the built-in providers:

```ts
import { CORE_EVENT_PROVIDERS, CORE_OBJECT_TYPES } from "@fennec-wge/plugins-core";
import { createGame } from "@fennec-wge/runtime";
import { createEventSystem } from "./project/scenes/desert/desert.events";

const game = createGame({
  data,
  objectTypes: CORE_OBJECT_TYPES,
  providers: CORE_EVENT_PROVIDERS,
  events: createEventSystem,
  seed: 1,
});
```

In M4 the render demo compiles its sheet with a small Vite plugin
(`apps/demo/event-sheets-plugin.ts`); exported games get a real build in M12.
