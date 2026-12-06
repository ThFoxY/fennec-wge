# ADR-0045: Feed input to each tick as ordered events, with keys by position or character

- Status: Proposed
- Date: 2026-12-06
- Deciders: @ThFoxY

## Context

Input is the only outside data that enters game logic, so it must be recorded and replayed
exactly ([ADR-0009](0009-deterministic-runtime-with-replay.md)). Players use different
keyboard layouts: a game designed for W, A, S and D should work with Z, Q, S and D on an
AZERTY keyboard, while a key named by its character, such as "F to fire", should follow
the character. Events should stay simple: one condition per intent, not combinations.
Gamepad and mouse come later.

## Decision

- **Input events.** The host turns platform events into input events, such as
  `{ device: "keyboard", type: "down", code: "KeyW", key: "z" }`, and queues them. Each
  tick receives, in arrival order, the events queued since the previous tick. These lists
  are what M7 records. Logic never sees browser events.
- **Keys have a position and a character.** `code` is the physical position, named after
  the US QWERTY layout (`KeyW`, `Space`, `ArrowLeft`); it does not depend on the layout.
  `key` is the character the player's layout gives, with single letters in lower case, so
  Shift does not change a letter. It can change other characters: Shift+1 gives "!" on
  QWERTY, and "1" itself needs Shift on AZERTY. The host records `key` in that form. A key
  released counts as releasing the character it had when pressed. A character is held
  while any key giving it is held.
- **Two kinds of conditions**, which the event editor (M10) will show as two conditions,
  and the docs will explain:
  - "When key Z is pressed (position)": the key at that place on the keyboard, so WASD
    becomes ZQSD on AZERTY. The editor shows the position with the developer's layout.
  - "When key Z is pressed (character)": the key that types that character.
- **Per tick, for each key:** held, pressed during this tick, released during this tick. A
  key pressed and released within one tick still counts as pressed.
- **Lost focus.** The host releases every held key when the page loses focus or is
  hidden, through ordinary events, so no key stays stuck and replays see it too. It does
  the same when a Meta key is released, since macOS sends no key-up for keys released
  while Cmd is held.
- **Auto-repeat** events are ignored, and so are keys the browser cannot name (an empty
  `code` or `key`, as some virtual keyboards send).
- The event type has a `device` field, so mouse and gamepad events ("When button X is
  pressed") join the same queue later.

Rejected alternatives:

- Positions only: "F to fire" would need a different key on some layouts.
- Characters only: a WASD game would be awkward on AZERTY.
- Reading the keyboard state directly at each tick: input arriving between ticks, or a
  tap shorter than a tick, would be lost, and nothing could be recorded.

## Consequences

- Replays do not depend on the player's keyboard layout: they hold both values.
- The editor needs the developer's layout names for positions (the Keyboard Map API where
  browsers offer it, QWERTY names elsewhere).
- Mouse and gamepad need their own ADR when they are added.
