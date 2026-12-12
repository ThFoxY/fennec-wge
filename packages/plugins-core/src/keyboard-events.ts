/**
 * The `Keyboard` conditions: one per intent, by key position or by character
 * (docs/adr/0045, docs/adr/0055).
 */
import type { EventProvider, GlobalCondition, KeyboardState } from "@fennec-wge/runtime";
import { stringParameter } from "./parameters.ts";

const POSITION = stringParameter(
  "code",
  'The key\'s position, as a KeyboardEvent code such as "ArrowUp" or "KeyW": "KeyW" is Z on an AZERTY keyboard.',
);
const CHARACTER = stringParameter(
  "character",
  'The character the key types, such as "w"; upper and lower case are the same.',
);

/** A condition that reads the keyboard with one string argument. */
function keyCondition(
  description: string,
  parameter: typeof POSITION,
  read: (keyboard: KeyboardState, key: string) => boolean,
): GlobalCondition {
  return {
    description,
    parameters: [parameter],
    test: (game, [key]) => read(game.keyboard, key as string),
  };
}

/** Keyboard input, read once per tick. */
export const KEYBOARD_EVENTS: EventProvider = {
  name: "Keyboard",
  description: "The keyboard, read once per tick.",
  conditions: {
    keyHeldByPosition: keyCondition(
      "Is the key at this position held down?",
      POSITION,
      (keyboard, code) => keyboard.isPositionDown(code),
    ),
    keyPressedByPosition: keyCondition(
      "Was the key at this position pressed during this tick?",
      POSITION,
      (keyboard, code) => keyboard.wasPositionPressed(code),
    ),
    keyReleasedByPosition: keyCondition(
      "Was the key at this position released during this tick?",
      POSITION,
      (keyboard, code) => keyboard.wasPositionReleased(code),
    ),
    keyHeldByCharacter: keyCondition(
      "Is a key that types this character held down?",
      CHARACTER,
      (keyboard, character) => keyboard.isCharacterDown(character),
    ),
    keyPressedByCharacter: keyCondition(
      "Was a key that types this character pressed during this tick?",
      CHARACTER,
      (keyboard, character) => keyboard.wasCharacterPressed(character),
    ),
    keyReleasedByCharacter: keyCondition(
      "Was a key that types this character released during this tick?",
      CHARACTER,
      (keyboard, character) => keyboard.wasCharacterReleased(character),
    ),
  },
};
