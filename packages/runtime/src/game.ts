/**
 * A game: its world, its random generator, its keyboard and its tick count, stepped one
 * tick at a time (docs/adr/0041, docs/adr/0044). Nothing here reads the clock: the host
 * decides when to step, so the same seed and inputs always give the same game.
 */
import { hashValue } from "./canonical-encoding.ts";
import type { InputEvent } from "./input.ts";
import { Keyboard, type KeyboardState } from "./keyboard.ts";
import { Random } from "./random.ts";
import { World } from "./world.ts";

/** Game logic runs this many ticks per second. */
export const TICK_RATE = 60;

/** The length of one tick, in seconds. Multiply speeds per second by it. */
export const TICK_SECONDS = 1 / TICK_RATE;

/** Version of the hashed state layout; changing it changes every hash. */
const STATE_HASH_VERSION = 1;

/** A step of game logic, run once per tick, in the order the game was given. */
export interface System {
  /** A name, unique within the game, for error messages and debugging tools. */
  readonly name: string;
  readonly run: (game: Game) => void;
}

/** What a game is made of: its seed, its systems and how it starts. */
export interface GameOptions {
  /** The random generator's seed: an integer from 0 to 2^32 − 1. */
  readonly seed: number;
  /** The systems, in the order they run each tick. */
  readonly systems: readonly System[];
  /** Creates the initial entities. It may draw random numbers. */
  readonly setup?: (game: Game) => void;
}

/** A running game. */
export class Game {
  readonly world = new World();
  readonly random: Random;
  private readonly input = new Keyboard();
  private readonly systems: readonly System[];
  private ticks = 0;
  private stepping = false;

  constructor(options: GameOptions) {
    const names = new Set<string>();
    for (const system of options.systems) {
      if (names.has(system.name)) {
        throw new TypeError(`Two systems are named ${system.name}: give each its own name`);
      }
      names.add(system.name);
    }
    this.random = new Random(options.seed);
    this.systems = [...options.systems];
    options.setup?.(this);
  }

  /** The number of ticks run so far: game time. */
  get tick(): number {
    return this.ticks;
  }

  /** Game time in seconds: the tick count divided by the tick rate. */
  get seconds(): number {
    return this.ticks / TICK_RATE;
  }

  /** The keyboard, read-only: input enters only through `step`. */
  get keyboard(): KeyboardState {
    return this.input;
  }

  /**
   * Runs one tick: applies the input events received since the previous tick, in order,
   * then runs every system in order, then counts the tick. A system cannot step the game.
   */
  step(events: readonly InputEvent[] = []): void {
    if (this.stepping) throw new Error("A system cannot step the game: ticks run one at a time");
    this.stepping = true;
    try {
      this.input.update(events);
      for (const system of this.systems) system.run(this);
      this.ticks++;
    } finally {
      this.stepping = false;
    }
  }

  /**
   * Hashes the game state (docs/adr/0043): the tick count, the random generator, every
   * entity with its components, and the held keys. Equal states give equal hashes.
   */
  hash(): string {
    return hashValue(
      {
        version: STATE_HASH_VERSION,
        tick: this.ticks,
        random: [...this.random.getState()],
        world: this.world.toPlain(),
        keys: this.input.toPlain(),
      },
      "the game state",
    );
  }
}
