import { describe, expect, it } from "vitest";
import type { InputEvent } from "./input.ts";
import { Keyboard, normalizeCharacter } from "./keyboard.ts";

const down = (code: string, key: string): InputEvent => ({
  device: "keyboard",
  type: "down",
  code,
  key,
});
const up = (code: string, key: string): InputEvent => ({
  device: "keyboard",
  type: "up",
  code,
  key,
});

describe("Keyboard", () => {
  it("knows a key by its position and by its character", () => {
    // The key at W's place on QWERTY gives "z" on AZERTY.
    const keyboard = new Keyboard();
    keyboard.update([down("KeyW", "z")]);
    expect(keyboard.isPositionDown("KeyW")).toBe(true);
    expect(keyboard.isCharacterDown("z")).toBe(true);
    expect(keyboard.isCharacterDown("w")).toBe(false);
    expect(keyboard.isPositionDown("KeyZ")).toBe(false);
  });

  it("reports a press and a release only during their own tick", () => {
    const keyboard = new Keyboard();
    keyboard.update([down("Space", " ")]);
    expect(keyboard.wasPositionPressed("Space")).toBe(true);
    expect(keyboard.wasCharacterPressed(" ")).toBe(true);
    keyboard.update([]);
    expect(keyboard.wasPositionPressed("Space")).toBe(false);
    expect(keyboard.isPositionDown("Space")).toBe(true);
    keyboard.update([up("Space", " ")]);
    expect(keyboard.wasPositionReleased("Space")).toBe(true);
    expect(keyboard.wasCharacterReleased(" ")).toBe(true);
    expect(keyboard.isPositionDown("Space")).toBe(false);
    keyboard.update([]);
    expect(keyboard.wasPositionReleased("Space")).toBe(false);
  });

  it("counts a tap shorter than a tick as a press", () => {
    const keyboard = new Keyboard();
    keyboard.update([down("KeyF", "f"), up("KeyF", "f")]);
    expect(keyboard.wasPositionPressed("KeyF")).toBe(true);
    expect(keyboard.wasCharacterPressed("f")).toBe(true);
    expect(keyboard.wasPositionReleased("KeyF")).toBe(true);
    expect(keyboard.isPositionDown("KeyF")).toBe(false);
  });

  it("ignores Shift for letters, and releases the character the key had when pressed", () => {
    const keyboard = new Keyboard();
    keyboard.update([down("KeyA", "A")]);
    expect(keyboard.isCharacterDown("a")).toBe(true);
    expect(keyboard.isCharacterDown("A")).toBe(true);
    // Shift was let go before the key: the browser now reports "a".
    keyboard.update([up("KeyA", "a")]);
    expect(keyboard.wasCharacterReleased("A")).toBe(true);
    expect(keyboard.isCharacterDown("a")).toBe(false);
  });

  it("keeps a character held while any key giving it is held", () => {
    const keyboard = new Keyboard();
    keyboard.update([down("Digit1", "1")]);
    keyboard.update([down("Numpad1", "1")]);
    expect(keyboard.wasCharacterPressed("1")).toBe(false);
    keyboard.update([up("Digit1", "1")]);
    expect(keyboard.isCharacterDown("1")).toBe(true);
    expect(keyboard.wasCharacterReleased("1")).toBe(false);
    expect(keyboard.wasPositionReleased("Digit1")).toBe(true);
    keyboard.update([up("Numpad1", "1")]);
    expect(keyboard.wasCharacterReleased("1")).toBe(true);
  });

  it("ignores a press of a held key and a release of a key not held", () => {
    const keyboard = new Keyboard();
    keyboard.update([up("KeyQ", "q")]);
    expect(keyboard.wasPositionReleased("KeyQ")).toBe(false);
    keyboard.update([down("KeyQ", "q")]);
    keyboard.update([down("KeyQ", "q")]);
    expect(keyboard.wasPositionPressed("KeyQ")).toBe(false);
  });

  it("lists held keys sorted by position", () => {
    const keyboard = new Keyboard();
    keyboard.update([down("KeyW", "z"), down("ArrowLeft", "ArrowLeft"), down("KeyD", "D")]);
    expect(keyboard.toPlain()).toEqual([
      { code: "ArrowLeft", key: "ArrowLeft" },
      { code: "KeyD", key: "d" },
      { code: "KeyW", key: "z" },
    ]);
  });

  it("changes nothing when one event of a tick is invalid", () => {
    const keyboard = new Keyboard();
    keyboard.update([down("KeyB", "b")]);
    const invalid = { device: "keyboard", type: "down", code: "" } as unknown as InputEvent;
    expect(() => keyboard.update([down("KeyA", "a"), invalid, up("KeyB", "b")])).toThrow();
    expect(keyboard.isPositionDown("KeyA")).toBe(false);
    expect(keyboard.isPositionDown("KeyB")).toBe(true);
    expect(keyboard.wasPositionPressed("KeyB")).toBe(true);
  });

  it.each([
    [null, "An input event must be an object"],
    [{ device: "mouse" }, "Unknown input device: mouse"],
    [
      { device: "keyboard", type: "hold" },
      'A keyboard event\'s type must be "down" or "up", not hold',
    ],
    [{ device: "keyboard", type: "down", code: "", key: "a" }, "A keyboard event needs a code"],
    [{ device: "keyboard", type: "up", code: "KeyA" }, "A keyboard event needs a key"],
  ])("refuses the event %j", (event, message) => {
    expect(() => new Keyboard().update([event as InputEvent])).toThrow(message);
  });
});

describe("normalizeCharacter", () => {
  it.each([
    ["A", "a"],
    ["É", "é"],
    ["1", "1"],
    ["!", "!"],
    [" ", " "],
    ["ArrowLeft", "ArrowLeft"],
    ["\u{1f98a}", "\u{1f98a}"],
  ])("turns %j into %j", (key, expected) => {
    expect(normalizeCharacter(key)).toBe(expected);
  });
});
