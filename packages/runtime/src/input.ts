/**
 * Input events: the only outside data that enters game logic (docs/adr/0045). The host
 * turns platform events into these, and each tick receives the ones queued since the
 * previous tick, in order. M7 records them to replay a game.
 */

/**
 * A key pressed or released. `code` is the key's position, named after the US QWERTY
 * layout (`KeyW`, `Space`, `ArrowLeft`), whatever the player's layout. `key` is the
 * character or name the player's layout gives it (`z`, ` `, `ArrowLeft`), as the browser
 * reports it.
 */
export interface KeyInputEvent {
  readonly device: "keyboard";
  readonly type: "down" | "up";
  readonly code: string;
  readonly key: string;
}

/** An input event. Mouse and gamepad events will join this union. */
export type InputEvent = KeyInputEvent;

/**
 * Checks that a value is an input event, since events may come from a recording. Throws a
 * TypeError saying what is wrong.
 */
export function checkInputEvent(value: unknown): asserts value is InputEvent {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("An input event must be an object");
  }
  const event = value as Record<string, unknown>;
  if (event["device"] !== "keyboard") {
    throw new TypeError(`Unknown input device: ${String(event["device"])}`);
  }
  if (event["type"] !== "down" && event["type"] !== "up") {
    throw new TypeError(
      `A keyboard event's type must be "down" or "up", not ${String(event["type"])}`,
    );
  }
  for (const field of ["code", "key"]) {
    const text = event[field];
    if (typeof text !== "string" || text === "") {
      throw new TypeError(`A keyboard event needs a ${field}, as a non-empty string`);
    }
  }
}
