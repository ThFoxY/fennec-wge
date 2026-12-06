/**
 * A small sample simulation for tests and the headless demo: squares bounce in an arena,
 * live for a random time, and are replaced at random places. The arrow keys push them, by
 * position; the N key adds one, by character. It uses every part of the runtime: entities
 * and components, ordered systems, the seeded generator and both kinds of key conditions.
 */
import {
  defineComponent,
  type Game,
  type GameOptions,
  type HeadlessResult,
  type InputEvent,
  runHeadless,
  TICK_SECONDS,
} from "@fennec-wge/runtime";

/** The arena's size, in pixels. */
export const ARENA = { width: 320, height: 180 } as const;

/** How many squares the simulation starts with. */
export const START_SQUARES = 20;

const Position = defineComponent<{ x: number; y: number }>("position");
/** Speed in pixels per second. */
const Velocity = defineComponent<{ x: number; y: number }>("velocity");
/** Ticks lived, and ticks to live. */
const Life = defineComponent<{ age: number; length: number }>("life");

/** Push of a held arrow key, in pixels per second, each second. */
const PUSH = 60;

/** The simulation, for a seed. */
export function bouncingSimulation(seed: number): GameOptions {
  return {
    seed,
    setup: (game) => {
      for (let index = 0; index < START_SQUARES; index++) {
        addSquare(
          game,
          game.random.nextFloat() * ARENA.width,
          game.random.nextFloat() * ARENA.height,
        );
      }
    },
    systems: [
      {
        name: "add-on-n",
        run: (game) => {
          if (game.keyboard.wasCharacterPressed("n"))
            addSquare(game, ARENA.width / 2, ARENA.height / 2);
        },
      },
      {
        name: "push-with-arrows",
        run: (game) => {
          const push =
            (game.keyboard.isPositionDown("ArrowRight") ? PUSH : 0) -
            (game.keyboard.isPositionDown("ArrowLeft") ? PUSH : 0);
          if (push === 0) return;
          for (const entity of game.world.query(Velocity)) {
            const velocity = game.world.get(entity, Velocity);
            if (velocity !== undefined) velocity.x += push * TICK_SECONDS;
          }
        },
      },
      {
        name: "move-and-bounce",
        run: (game) => {
          for (const entity of game.world.query(Position, Velocity)) {
            const position = game.world.get(entity, Position);
            const velocity = game.world.get(entity, Velocity);
            if (position === undefined || velocity === undefined) continue;
            position.x += velocity.x * TICK_SECONDS;
            position.y += velocity.y * TICK_SECONDS;
            if (position.x < 0 || position.x > ARENA.width) {
              velocity.x = -velocity.x;
              position.x = Math.min(Math.max(position.x, 0), ARENA.width);
            }
            if (position.y < 0 || position.y > ARENA.height) {
              velocity.y = -velocity.y;
              position.y = Math.min(Math.max(position.y, 0), ARENA.height);
            }
          }
        },
      },
      {
        name: "age-and-replace",
        run: (game) => {
          for (const entity of game.world.query(Life)) {
            const life = game.world.get(entity, Life);
            if (life === undefined || ++life.age < life.length) continue;
            game.world.destroy(entity);
            addSquare(
              game,
              game.random.nextFloat() * ARENA.width,
              game.random.nextFloat() * ARENA.height,
            );
          }
        },
      },
    ],
  };
}

/** Adds a square at a place, with a random speed and lifetime. */
function addSquare(game: Game, x: number, y: number): void {
  const entity = game.world.create();
  game.world.add(entity, Position, { x, y });
  game.world.add(entity, Velocity, {
    x: game.random.nextFloat() * 160 - 80,
    y: game.random.nextFloat() * 160 - 80,
  });
  game.world.add(entity, Life, { age: 0, length: game.random.nextInt(120, 480) });
}

const key = (type: "down" | "up", code: string, character: string): InputEvent => ({
  device: "keyboard",
  type,
  code,
  key: character,
});

/**
 * Scripted input, by tick: the right arrow held for two seconds, a tap on N, then the left
 * arrow held for one second while N is held for half a second.
 */
export const BOUNCING_INPUTS: ReadonlyMap<number, readonly InputEvent[]> = new Map([
  [60, [key("down", "ArrowRight", "ArrowRight")]],
  [180, [key("up", "ArrowRight", "ArrowRight")]],
  [240, [key("down", "KeyN", "n")]],
  [241, [key("up", "KeyN", "n")]],
  [300, [key("down", "ArrowLeft", "ArrowLeft"), key("down", "KeyN", "n")]],
  [330, [key("up", "KeyN", "n")]],
  [360, [key("up", "ArrowLeft", "ArrowLeft")]],
]);

/** Runs the simulation headless with the scripted input, for 600 ticks by default. */
export function runBouncingSimulation(seed: number, ticks = 600): HeadlessResult {
  const inputs = new Map([...BOUNCING_INPUTS].filter(([tick]) => tick < ticks));
  return runHeadless({ ...bouncingSimulation(seed), ticks, inputs });
}
