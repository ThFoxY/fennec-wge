import { describe, expect, it } from "vitest";
import { Game, type GameOptions, type System, TICK_RATE, TICK_SECONDS } from "./game.ts";
import type { InputEvent } from "./input.ts";
import { defineComponent } from "./world.ts";

const Position = defineComponent<{ x: number }>("position");

const press = (code: string, key: string): InputEvent => ({
  device: "keyboard",
  type: "down",
  code,
  key,
});

/** Moves every entity right by a random step, and further while the right arrow is held. */
const move: System = {
  name: "move",
  run: (game) => {
    for (const entity of game.world.query(Position)) {
      const position = game.world.get(entity, Position);
      if (position === undefined) continue;
      position.x += game.random.nextInt(1, 3);
      if (game.keyboard.isPositionDown("ArrowRight")) position.x += 10;
    }
  },
};

const options: GameOptions = {
  seed: 1,
  systems: [move],
  setup: (game) => {
    for (let index = 0; index < 3; index++) {
      game.world.add(game.world.create(), Position, { x: game.random.nextInt(0, 100) });
    }
  },
};

describe("Game", () => {
  it("runs 60 ticks per second", () => {
    expect(TICK_RATE).toBe(60);
    expect(TICK_SECONDS).toBe(1 / 60);
    const game = new Game({ seed: 0, systems: [] });
    for (let index = 0; index < 90; index++) game.step();
    expect(game.tick).toBe(90);
    expect(game.seconds).toBe(1.5);
  });

  it("runs the setup, then input, then the systems in the order given, each tick", () => {
    const calls: string[] = [];
    const system = (name: string): System => ({
      name,
      run: (game) => calls.push(`${name}@${game.tick}:${game.keyboard.wasPositionPressed("KeyA")}`),
    });
    const game = new Game({
      seed: 0,
      systems: [system("b"), system("a"), system("c")],
      setup: () => calls.push("setup"),
    });
    game.step([press("KeyA", "a")]);
    game.step();
    expect(calls).toEqual([
      "setup",
      "b@0:true",
      "a@0:true",
      "c@0:true",
      "b@1:false",
      "a@1:false",
      "c@1:false",
    ]);
  });

  it("counts seconds exactly", () => {
    const game = new Game({ seed: 0, systems: [] });
    for (let index = 0; index < 23; index++) game.step();
    expect(game.seconds).toBe(23 / 60);
  });

  it("refuses a system that steps the game", () => {
    const game = new Game({
      seed: 0,
      systems: [{ name: "nested", run: (inner) => inner.step() }],
    });
    expect(() => game.step()).toThrow("A system cannot step the game");
    expect(game.tick).toBe(0);
    const calm = new Game({ seed: 0, systems: [] });
    calm.step();
    expect(calm.tick).toBe(1);
  });

  it("refuses two systems with the same name", () => {
    expect(() => new Game({ seed: 0, systems: [move, move] })).toThrow(
      "Two systems are named move",
    );
  });

  it("gives the same hash for the same seed and inputs", () => {
    const run = () => {
      const game = new Game(options);
      for (let tick = 0; tick < 30; tick++)
        game.step(tick === 10 ? [press("ArrowRight", "ArrowRight")] : []);
      return game.hash();
    };
    expect(run()).toMatch(/^[0-9a-f]{64}$/);
    expect(run()).toBe(run());
  });

  it("gives another hash when the seed, the inputs or the tick count differ", () => {
    const hashes = new Set<string>();
    for (const seed of [1, 2]) {
      for (const events of [[], [press("ArrowRight", "ArrowRight")]]) {
        const game = new Game({ ...options, seed });
        game.step(events);
        hashes.add(game.hash());
        game.step();
        hashes.add(game.hash());
      }
    }
    expect(hashes.size).toBe(8);
  });

  it("hashes the held keys, which the next tick depends on", () => {
    const quiet = new Game({ seed: 0, systems: [] });
    const held = new Game({ seed: 0, systems: [] });
    quiet.step();
    held.step([press("KeyZ", "z")]);
    expect(held.hash()).not.toBe(quiet.hash());
  });

  it("names the component that cannot be hashed", () => {
    const Broken = defineComponent<{ callback: () => void }>("broken");
    const game = new Game({
      seed: 0,
      systems: [],
      setup: (setup) => setup.world.add(setup.world.create(), Broken, { callback: () => {} }),
    });
    expect(() => game.hash()).toThrow(
      "Cannot hash the game state.world.entities[0][1].broken.callback: it is a function",
    );
  });
});
