/**
 * The keyboard as game logic sees it (docs/adr/0045). Each key can be asked for by its
 * position (`KeyW`: W on QWERTY, Z on AZERTY) or by its character (`z`), the two kinds of
 * conditions the event editor offers.
 */
import type { PlainValue } from "./canonical-encoding.ts";
import { checkInputEvent, type InputEvent } from "./input.ts";

/**
 * Normalizes a character so Shift does not change it: one letter becomes lower case,
 * without locale rules, so every machine agrees. Names such as `ArrowLeft` stay as they are.
 */
export function normalizeCharacter(key: string): string {
  return isOneCharacter(key) ? key.toLowerCase() : key;
}

/** One code point: one UTF-16 unit, or a surrogate pair. Allocates nothing. */
function isOneCharacter(key: string): boolean {
  if (key.length === 1) return true;
  if (key.length !== 2) return false;
  const high = key.charCodeAt(0);
  const low = key.charCodeAt(1);
  return high >= 0xd800 && high <= 0xdbff && low >= 0xdc00 && low <= 0xdfff;
}

/**
 * The keyboard as game logic reads it: which keys are held, and which were pressed or
 * released during the current tick, by position or by character.
 */
export interface KeyboardState {
  /** Tells whether the key at this position is held. */
  isPositionDown(code: string): boolean;
  /** Tells whether the key at this position was pressed during this tick. */
  wasPositionPressed(code: string): boolean;
  /** Tells whether the key at this position was released during this tick. */
  wasPositionReleased(code: string): boolean;
  /** Tells whether a key giving this character is held. Upper and lower case are the same. */
  isCharacterDown(character: string): boolean;
  /** Tells whether a key giving this character was pressed during this tick. */
  wasCharacterPressed(character: string): boolean;
  /** Tells whether the last key giving this character was released during this tick. */
  wasCharacterReleased(character: string): boolean;
  /** The held keys, sorted by position: what the next tick depends on. */
  heldKeys(): { readonly code: string; readonly key: string }[];
}

/** Which keys are held, and which were pressed or released during the current tick. */
export class Keyboard implements KeyboardState {
  /** Held keys: position to the character it had when pressed. */
  private readonly held = new Map<string, string>();
  /** How many held keys give each character: two keys can give the same one. */
  private readonly heldCharacters = new Map<string, number>();
  private readonly pressedPositions = new Set<string>();
  private readonly releasedPositions = new Set<string>();
  private readonly pressedCharacters = new Set<string>();
  private readonly releasedCharacters = new Set<string>();

  /**
   * Starts a tick: forgets the previous tick's presses and releases, then applies this
   * tick's events in order. A key pressed again while held, or released while not held, is
   * ignored. Every event is checked first: if one is invalid, nothing changes. The runtime
   * calls this; game logic does not.
   */
  update(events: readonly InputEvent[]): void {
    for (const event of events) checkInputEvent(event);
    this.pressedPositions.clear();
    this.releasedPositions.clear();
    this.pressedCharacters.clear();
    this.releasedCharacters.clear();
    for (const event of events) {
      if (event.type === "down") this.press(event.code, normalizeCharacter(event.key));
      else this.release(event.code);
    }
  }

  /** Tells whether the key at this position is held. */
  isPositionDown(code: string): boolean {
    return this.held.has(code);
  }

  /** Tells whether the key at this position was pressed during this tick. */
  wasPositionPressed(code: string): boolean {
    return this.pressedPositions.has(code);
  }

  /** Tells whether the key at this position was released during this tick. */
  wasPositionReleased(code: string): boolean {
    return this.releasedPositions.has(code);
  }

  /** Tells whether a key giving this character is held. Upper and lower case are the same. */
  isCharacterDown(character: string): boolean {
    return this.heldCharacters.has(normalizeCharacter(character));
  }

  /** Tells whether a key giving this character was pressed during this tick. */
  wasCharacterPressed(character: string): boolean {
    return this.pressedCharacters.has(normalizeCharacter(character));
  }

  /** Tells whether the last key giving this character was released during this tick. */
  wasCharacterReleased(character: string): boolean {
    return this.releasedCharacters.has(normalizeCharacter(character));
  }

  /** The held keys, sorted by position: what the next tick depends on. */
  heldKeys(): { readonly code: string; readonly key: string }[] {
    return [...this.held]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([code, key]) => ({ code, key }));
  }

  /** The held keys as plain data, for hashing. */
  toPlain(): PlainValue {
    return this.heldKeys();
  }

  private press(code: string, character: string): void {
    if (this.held.has(code)) return;
    this.held.set(code, character);
    this.pressedPositions.add(code);
    const count = this.heldCharacters.get(character) ?? 0;
    this.heldCharacters.set(character, count + 1);
    if (count === 0) this.pressedCharacters.add(character);
  }

  private release(code: string): void {
    const character = this.held.get(code);
    if (character === undefined) return;
    this.held.delete(code);
    this.releasedPositions.add(code);
    const count = this.heldCharacters.get(character) ?? 1;
    if (count > 1) {
      this.heldCharacters.set(character, count - 1);
    } else {
      this.heldCharacters.delete(character);
      this.releasedCharacters.add(character);
    }
  }
}
