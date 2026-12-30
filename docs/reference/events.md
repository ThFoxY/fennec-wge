# Events

Game logic in Fennec is a list of **events**. Each event has **conditions** and
**actions**: when its conditions are true, its actions run. Each scene has one event sheet,
`scenes/<name>/<name>.events`, a text file you can read, write and merge in Git, and every
scene may call the [functions](#functions) of `functions.events`. The visual event editor
shows and edits [the same list](#the-event-editor).

Decisions: [ADR-0052](../adr/0052-event-text-syntax.md) (syntax),
[ADR-0053](../adr/0053-syntax-tree-and-generated-code.md) (compiled code),
[ADR-0054](../adr/0054-picking-semantics.md) (picking),
[ADR-0055](../adr/0055-event-members-plugin-api.md) (conditions and actions of plugins),
[ADR-0056](../adr/0056-typed-variables-in-three-scopes.md) (variables),
[ADR-0057](../adr/0057-expressions-in-event-sheets.md) (expressions),
[ADR-0059](../adr/0059-or-lines-and-for-each-loops.md) (`or` lines and `for each`),
[ADR-0060](../adr/0060-event-functions.md) (functions),
[ADR-0078](../adr/0078-event-sections.md) (sections),
[ADR-0079](../adr/0079-xor-lines.md) (`xor` lines),
[ADR-0080](../adr/0080-event-titles-and-comments.md) (names and comments).

## An example

```text
# The fennec walks right with the arrow key, or with D.
event k3x9w2a7p1qd "Walk right"
  when Keyboard.keyHeldByPosition("ArrowRight")
  or Keyboard.keyHeldByPosition("KeyD")
  do Fennec.moveAtSpeed(90, 0)
  do Fennec.playAnimation("run")

  # Only the fennecs that still face left turn round.
  event q8m2c5v0b7ne
    when Fennec.isFlipped()
    do Fennec.setFlipped(false)

# A gem near the fennec is collected, and the score shows on the screen.
event 7tq0h2kd9w1c "Collect a gem"
  when Gem.isNear(Fennec, 12)
  do Gem.destroy()
  do addScore(10)

# Adds points to the score, and shows it.
function addScore(points: number)
  do scene.score += points
  do Score.setText("Score: " + str(scene.score))
```

## The event editor

In the editor, **Events** shows the sheet of the scene, and **Functions** shows
`functions.events`. It edits the text file: comments, names and blank lines stay
([ADR-0075](../adr/0075-event-editor-edits-the-syntax-tree.md)). A sheet has three views
([ADR-0077](../adr/0077-event-editor-grid.md)):

- **Grid** has a row for each event, with its conditions on the left, and a column for the
  variables, the functions and each object of the scene. A cell shows the icon of its action, or
  "…" and how many there are. Click an empty cell to add an action there.
- **List** writes the actions beside the conditions, from first to last.
- **Text** shows the file, to read or copy it.

The panel at the right shows the event selected. Its actions run from first to last, in the same
frame: drag one to change the order. `Gem.isNear(Fennec, 12)` reads "is within 12 px of", with
the pictures of the two objects; point at a picture to see its name. The numbers of the events
follow their order, and are not in the file.

[Sections](#sections) group events under a bar that folds. **New section** asks for a name, an
icon and two colors, which the numbers of its events take. The "…" of a section, or a right click
on it, adds an event, a section or a comment inside, turns the section off, or removes it with or
without its events. To put an event in a section, drag it by its handle, or choose the section in
the settings of the event. What is folded stays on your device: it is not in the project.

- **Add** a condition or an action with menus: choose an object or a built-in, then what it
  does, then the values. **Compare values**, **Change a variable** and **Call a function** are
  in the same menu.
- **Values** are written as in the file, such as `Fennec.x() + 8`; a menu inserts variables and
  values. A text needs no quotes, unless you choose to calculate it.
- **and, or, xor:** the word before a condition says how it joins those above. Click it to
  change it. A bracket shows the conditions of one group.
- **Comments** between events can have colors. The editor warns when the text would be hard to
  read.
- **Double-click** a value to change it in its place, or the rest of a line to change all of it.
- **Edit as text** opens any line as the file writes it.
- **Keys:** the arrows go from line to line, Enter changes a line, F2 its first value in
  its place, Delete removes it, and Alt with an arrow moves it.
- A mistake is refused at once, with its reason. A file with mistakes made elsewhere must be
  corrected there first.

## Syntax

| Line                               | Meaning                                                                    |
| ---------------------------------- | -------------------------------------------------------------------------- |
| `event [id] ["name"]`              | Starts an event. The ID and the name are optional.                         |
| `disabled event [id] ["name"]`     | An event that does not run, with its sub-events. Its names are not checked |
| `when Owner.condition(values)`     | A condition of the event above                                             |
| `when not Owner.condition(values)` | The opposite condition                                                     |
| `when a < b`                       | A comparison: `=`, `!=`, `<`, `<=`, `>` or `>=`                            |
| `or [not] test`                    | Another test for the `when` line above: [or lines](#or-lines)              |
| `xor [not] test`                   | The same, when only one test may hold: [xor lines](#xor-lines)             |
| `for each Owner`                   | Runs the event once per picked instance: [loops](#for-each-loops)          |
| `do Owner.action(values)`          | An action of the event above                                               |
| `do scene.score += 10`             | Changes a variable: `=`, `+=` or `-=`                                      |
| `do addScore(10)`                  | Calls a [function](#functions)                                             |
| `function name(p: type): type`     | Declares a function, at the top level                                      |
| `return [value]`                   | Ends a function, with the value it gives                                   |
| `section [id] "name"`              | Groups events: [sections](#sections)                                       |
| `# text`                           | A comment, on its own line                                                 |

- **Indentation:** two spaces per level, never tabs. Conditions and actions are indented
  two spaces under their event; a sub-event too, and its own lines two more.
- **Order:** an event lists its `for each` line, then its conditions, then its actions,
  then its sub-events. A function lists the same, with `return` lines among its actions.
- **Owner:** an object's name, such as `Fennec`, or a built-in such as `Keyboard`. Write a
  name that is not a single word in quotes: `"Big coin".moveBy(1, 0)`. An object cannot
  have a built-in's name in event sheets. A member of one of the object's
  [behaviors](#behaviors) puts the behavior's name in between: `Fennec.Platform.isOnFloor()`.
- **Values:** numbers (`90`, `-0.5`, `1e3`), strings in double quotes (`"run"`, with `\"`
  for a quote, `\\` for a backslash and `\n` for a new line), `true` and `false`, or an
  [expression](#variables-and-expressions).
- **Comments** belong to the line that comes after them: `fennec format` indents them like
  it, so a comment under the last action of an event moves above the next event. A comment left
  last in a section stays there. A comment may start with two colors, for the background and the
  text, that the editor shows: `# [#3f5a3f #f4f2ea] Three lives.`
- **IDs:** each event and each section gets a stable 12-character ID. Leave it out when you write an event
  by hand: `fennec format` adds it. Never copy an ID to another event.

`fennec check` reports every mistake at its line and column; `fennec format` writes the
canonical form: spacing, number and string spelling, and at most one blank line in a row.

`fennec check` knows each value's type, and the names of an object's animations, but not every
meaning of a string: an animation name that is computed, such as `"walk" + str(n)`, or given
to a function of the sheet, stops the game when it is wrong and the action runs, and a misspelled key code is never held.

## Variables and expressions

Variables are declared in the project's files, with their first value; the value gives
their type: number, string or boolean ([format](project-format.md#variables)).

| Expression          | Means                                                                  |
| ------------------- | ---------------------------------------------------------------------- |
| `game.lives`        | a game variable, from `fennec.json`                                    |
| `scene.score`       | a variable of the sheet's scene, from its `scene.json`                 |
| `Fennec.health`     | a variable of the object `Fennec`, one per instance                    |
| `Fennec.x()`        | a value given by the object's type, such as its position               |
| `Fennec`            | the object itself, for a parameter that takes one: `isNear(Fennec, 8)` |
| `+ - * / %` and `( )` | arithmetic; `+` also joins two strings                               |

`game` and `scene` are reserved: write an object with one of these names in quotes.
Division and remainder by zero give 0; a result too large for a number becomes
`Infinity`. A number and a string do not mix: `str()` turns a
value into a string.

| Function         | Gives                                                           |
| ---------------- | --------------------------------------------------------------- |
| `str(value)`     | the value as a string                                           |
| `floor(n)`       | `n` rounded down                                                |
| `round(n)`       | `n` rounded to the nearest whole number                         |
| `abs(n)`         | `n` without its sign                                            |
| `min(a, b)`      | the smaller number                                              |
| `max(a, b)`      | the larger number                                               |
| `random(n)`      | a whole number from 0 to n − 1, from the game's seeded generator |

- **Conditions:** `when` takes a plugin condition, a comparison, or a boolean value such
  as `when Player.hasKey`. `=` and `!=` compare any two values of the same type; `<`,
  `<=`, `>` and `>=` compare numbers. `not` works on all of them.
- **Actions:** `=` sets any variable; `+=` adds to a number or appends to a string; `-=`
  takes away from a number.
- `fennec check` knows the type of every expression, and reports a mistake such as
  `scene.score += "a"` at its line and column.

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
- **Expressions and picking.**
  - A comparison that reads an object keeps the instances it is true for, like a
    condition of that object. It may read one object only.
  - In a condition or action of an object, that object means the instance it runs on:
    `do Coin.setPosition(Coin.x() + 1, 0)` moves each picked coin.
  - Any other object means its first picked instance; with none, a value is `0`, `""` or
    `false`.
  - Changing an object variable runs on each picked instance; a game or scene variable
    changes once.
- **Destroying.** A destroyed instance leaves at once: later conditions and actions of
  the tick skip it.
- **Sub-events** run after their event's actions, only when its conditions held. They
  start from their event's picking and can narrow it; that never changes their event's
  picking.

## Or lines

An `or` line gives another test for the `when` line just above it; several `or` lines can
follow. The group holds when any of its tests holds. Each `when` group still joins the
others with "and".

```text
event "Walk right"
  when Keyboard.keyHeldByPosition("ArrowRight")
  or Keyboard.keyHeldByPosition("KeyD")
  do Fennec.moveAtSpeed(90, 0)
```

- Every test of the group starts from the picking before the group. The group then picks
  the instances that any test held for, in creation order.
- A test that holds without picking an object, such as a key being held, leaves that
  object's instances as they were.
- When no test holds, the event stops.

## Xor lines

`xor` joins tests like `or`, but the group holds when **exactly one** of them does: left or
right, not both.

```text
event "Walk"
  when Keyboard.keyHeldByPosition("ArrowLeft")
  xor Keyboard.keyHeldByPosition("ArrowRight")
  do Fennec.playAnimation("run")
```

- With three tests or more, still only one may hold.
- The tests are all about the game, such as keys, or all about the same object. The group then
  picks the instances for which exactly one test is true. It does not change what is picked of
  other objects, such as `Fennec` in `Gem.isNear(Fennec, 12)`.
- A group has `or` lines or `xor` lines, not both.

## Sections

A section groups events under a name, with an icon and two colors if you like. What is indented
under it belongs to it: events, comments and other sections.

```text
section "Gems" icon gem colors #6b5430 #f4f2ea
  event "Collect a gem"
    when Gem.isNear(Fennec, 12)
    do Gem.destroy()
```

- **It changes nothing in the game.** Events run in the order of the sheet, and picking does not
  pass through sections.
- `disabled section` turns off everything inside it. Its events keep their own state for when it
  is turned on again.
- A section is at the top level or in another section, never in an event or a function.
  Functions stay outside sections.
- The colors are the background, then the text, written `#rrggbb`. The icons are those the editor
  offers; `fennec check` warns about another name.

## For each loops

`for each Owner` comes first in an event. The event then runs once for each picked
instance of that object, in creation order, with only that instance picked: its
conditions, actions and sub-events see one instance at a time.

```text
# Each gem gets its rank, 1 to 5 in creation order, when the scene starts.
event "Number the gems"
  for each Gem
  when Scene.justStarted()
  do scene.gems += 1
  do Gem.rank = scene.gems
```

A loop in a sub-event goes over the instances its parent picked. An instance destroyed
earlier in the loop is skipped. A condition on another object runs again on every turn,
over all that object's instances: with many instances of both, test it before the loop,
in a parent event.

## Functions

A function is declared at the top level of a sheet, with typed parameters and, if it
gives a value, the type of that value. Its body is written like an event: conditions,
actions, `return` lines and sub-events.

```text
function addScore(points: number)
  do game.score += points
  do Score.setText("Score: " + str(game.score))

function danger(distance: number): number
  when distance < 20
  return 3
```

- **Names:** camelCase, like parameters. A function cannot take the name of a built-in
  function (`str`, `floor`…) or of a keyword; a parameter cannot take an object's name.
  Types are `number`, `string` and `boolean`.
- **Calls:** `do addScore(10)` in an action. A function that gives a value can also be
  used in an expression: `when danger(Fennec.x()) > 2`. `fennec check` checks the number
  and the types of the values.
- **Return:** `return value` ends the function with that value; `return` alone ends a
  function that gives none. A function that ends without `return`, or whose conditions do
  not hold, gives `0`, `""` or `false`.
- **Picking:** the body starts from the caller's picking, like a sub-event: it acts on the
  gem just collected. Called in a condition or action of an object, such as
  `do Dot.moveTo(f(Dot.x()))`, it runs for each instance and sees only that one. Called
  on its own, `do f(Dot.x())` runs once and reads the first picked instance.
- **Side effects:** a function used in a condition runs for each instance tested, and in
  every test of an `or` group, even after one held.
- **Recursion:** a function may call itself, or another that calls it back, up to 64
  calls deep; deeper, the game stops with an error that names the function.
- **Shared functions:** `functions.events`, at the project's root, holds functions only.
  Every scene's sheet can call them; a sheet's own function cannot take the name of a
  shared one. They cannot read `scene.` variables, which differ from scene to scene: give
  such values as parameters. `fennec check` reports their mistakes once, in that file.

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
| `isNear(object, distance)`  | another instance of the object is at most this many pixels away, top-left to top-left    |
| `collidesWith(object)`      | the instance's picture overlaps a picked instance of the object; touching does not count |

`collidesWith` picks the instances of both objects: in `when Gem.collidesWith(Fennec)`,
the actions see the gems touched and the fennecs touching them. With `not`, it keeps the
instances that touch none, and leaves the other object's picking alone. Test it outside a
`for each` loop where you can: inside one, it is tested once per instance, which is slow
with hundreds of instances (ROADMAP.md, Q13).

| Value | Gives                  |
| ----- | ---------------------- |
| `x()` | the instance's x       |
| `y()` | the instance's y       |

| Action                           | Does                                                                          |
| -------------------------------- | ----------------------------------------------------------------------------- |
| `setPosition(x, y)`              | puts the instance at this position                                            |
| `moveBy(x, y)`                   | moves it by this distance, once                                               |
| `moveAtSpeed(x, y)`              | moves it at this speed, in pixels per second, for one tick: run it every tick |
| `keepInScene(width, height)`     | moves it back inside the scene, given its size                                |
| `centerCamera(offsetX, offsetY)` | centers the camera on its position plus the offset: half its size centers it  |
| `destroy()`                      | removes the instance from the scene                                           |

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

### Text

Besides the members of every object:

| Value    | Gives          |
| -------- | -------------- |
| `text()` | the text shown |

| Action          | Does               |
| --------------- | ------------------ |
| `setText(text)` | shows another text |

### Counter

Besides the members of every object:

| Value     | Gives                |
| --------- | -------------------- |
| `value()` | the counter's number |

| Action            | Does                                       |
| ----------------- | ------------------------------------------ |
| `setValue(value)` | sets the number                            |
| `add(amount)`     | adds to the number; a negative amount takes away |

## Behaviors

An object's [behaviors](project-format.md#behaviors) move its instances each tick, before
the event sheet. Their members are written `Owner.Behavior.member(values)`, and pick
instances like the object's own.

```text
event "Jump sound"
  when Fennec.Platform.isJumping()
  do Fennec.playAnimation("jump")

event "Run with the mouse later"
  when Keyboard.keyHeldByPosition("KeyL")
  do Fennec.Platform.simulateControl("right")
```

8-direction and platform behaviors share these members:

| Member                     | Kind      | Gives or does                                                                    |
| -------------------------- | --------- | -------------------------------------------------------------------------------- |
| `isMoving()`               | condition | the instance has a speed                                                         |
| `speedX()`, `speedY()`     | value     | its speed in pixels per second, right and down positive                          |
| `simulateControl(control)` | action    | acts as if `"left"`, `"right"`, `"up"`, `"down"` or `"jump"` were held next tick |
| `setMaxSpeed(speed)`       | action    | changes the top speed                                                            |
| `stop()`                   | action    | stops it at once                                                                 |

The platform behavior adds:

| Member                | Kind      | Gives or does                           |
| --------------------- | --------- | --------------------------------------- |
| `isOnFloor()`         | condition | the instance stands on a solid          |
| `isJumping()`         | condition | it is in the air, going up              |
| `isFalling()`         | condition | it is in the air, going down            |
| `setJumpSpeed(speed)` | action    | changes the speed a jump starts with    |
| `setGravity(gravity)` | action    | changes how much faster it falls each second |

Behaviors do not animate: events choose the animation, as in the demo's
`scenes/cliffs/cliffs.events`.

## Compiled code

Each event sheet compiles to a TypeScript or JavaScript module that exports `createEventSystem`: one
block per event, one `if` for its conditions, one line per action, and a comment with the
event's line in the sheet. Functions, the sheet's own and the shared ones, are local
functions of the module, so each scene's module stands alone. Give it to `createGame` with the built-in providers:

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
