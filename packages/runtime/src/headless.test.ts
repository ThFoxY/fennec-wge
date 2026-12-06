import { describe, expect, it } from "vitest";
import type { GameOptions } from "./game.ts";
import { runHeadless } from "./headless.ts";
import type { InputEvent } from "./input.ts";
import { defineComponent } from "./world.ts";

const Ball = defineComponent<{ x: number; speed: number }>("ball");

/** Balls with random speeds bounce in a 100-unit box; Space adds a ball. */
const bouncing: GameOptions = {
  seed: 42,
  setup: (game) => {
    for (let index = 0; index < 10; index++) {
      game.world.add(game.world.create(), Ball, {
        x: game.random.nextInt(0, 100),
        speed: game.random.nextFloat() * 4 - 2,
      });
    }
  },
  systems: [
    {
      name: "spawn",
      run: (game) => {
        if (!game.keyboard.wasCharacterPressed(" ")) return;
        game.world.add(game.world.create(), Ball, { x: 50, speed: game.random.nextFloat() });
      },
    },
    {
      name: "bounce",
      run: (game) => {
        for (const entity of game.world.query(Ball)) {
          const ball = game.world.get(entity, Ball);
          if (ball === undefined) continue;
          ball.x += ball.speed;
          if (ball.x < 0 || ball.x > 100) ball.speed = -ball.speed;
        }
      },
    },
  ],
};

const space = (type: "down" | "up"): InputEvent => ({
  device: "keyboard",
  type,
  code: "Space",
  key: " ",
});
const inputs = new Map([
  [30, [space("down")]],
  [31, [space("up")]],
]);

describe("runHeadless", () => {
  it("gives the same hash twice for the same seed and inputs", () => {
    const first = runHeadless({ ...bouncing, ticks: 600, inputs });
    const second = runHeadless({ ...bouncing, ticks: 600, inputs });
    expect(first.hash).toBe(second.hash);
    expect(first.game.tick).toBe(600);
    expect(first.game.world.size).toBe(11);
  });

  it("gives another hash for another seed, other inputs or another length", () => {
    const reference = runHeadless({ ...bouncing, ticks: 600, inputs }).hash;
    expect(runHeadless({ ...bouncing, seed: 43, ticks: 600, inputs }).hash).not.toBe(reference);
    expect(runHeadless({ ...bouncing, ticks: 600 }).hash).not.toBe(reference);
    expect(
      runHeadless({ ...bouncing, ticks: 600, inputs: new Map([[29, [space("down")]]]) }).hash,
    ).not.toBe(reference);
    expect(runHeadless({ ...bouncing, ticks: 599, inputs }).hash).not.toBe(reference);
  });

  it("runs zero ticks", () => {
    expect(runHeadless({ ...bouncing, ticks: 0 }).game.tick).toBe(0);
    expect(() =>
      runHeadless({ ...bouncing, ticks: 0, inputs: new Map([[0, [space("down")]]]) }),
    ).toThrow("Inputs are given for tick 0, but no tick runs");
  });

  it.each([-1, 1.5, Number.NaN])("refuses %d ticks", (ticks) => {
    expect(() => runHeadless({ ...bouncing, ticks })).toThrow(RangeError);
  });

  it.each([10, -1, 0.5])("refuses inputs for tick %d when 10 run", (tick) => {
    expect(() =>
      runHeadless({ ...bouncing, ticks: 10, inputs: new Map([[tick, [space("down")]]]) }),
    ).toThrow(`Inputs are given for tick ${tick}, but the ticks run from 0 to 9`);
  });
});
