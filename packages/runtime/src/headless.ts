/**
 * Headless mode: runs a game for a number of ticks as fast as possible, with no screen,
 * clock or browser, in Node.js or anywhere else. Used by tests and, from M7, by
 * golden replays.
 */
import { Game, type GameOptions } from "./game.ts";
import type { InputEvent } from "./input.ts";

/** A game to run headless: its options, how many ticks to run, and the inputs to give. */
export interface HeadlessOptions extends GameOptions {
  /** How many ticks to run. */
  readonly ticks: number;
  /** Input events for some ticks, by tick number from 0, given at the start of that tick. */
  readonly inputs?: ReadonlyMap<number, readonly InputEvent[]>;
}

/** What a headless run gives: the game after its last tick, and its state hash. */
export interface HeadlessResult {
  /** The game after the last tick, to inspect. */
  readonly game: Game;
  /** The hash of its final state. */
  readonly hash: string;
}

/** Creates a game, runs it for the ticks asked, and hashes its final state. */
export function runHeadless(options: HeadlessOptions): HeadlessResult {
  const { ticks, inputs = new Map<number, readonly InputEvent[]>() } = options;
  if (!Number.isSafeInteger(ticks) || ticks < 0) {
    throw new RangeError(`The number of ticks must be a whole number, 0 or more, not ${ticks}`);
  }
  for (const tick of inputs.keys()) {
    if (!Number.isSafeInteger(tick) || tick < 0 || tick >= ticks) {
      const range = ticks === 0 ? "no tick runs" : `the ticks run from 0 to ${ticks - 1}`;
      throw new RangeError(`Inputs are given for tick ${tick}, but ${range}`);
    }
  }
  const game = new Game(options);
  for (let tick = 0; tick < ticks; tick++) game.step(inputs.get(tick));
  return { game, hash: game.hash() };
}
