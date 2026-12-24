import { describe, expect, it } from "vitest";
import { Game, type GameOptions } from "./game.ts";
import type { InputEvent } from "./input.ts";
import { type Replay, ReplayRecorder, runReplay } from "./replay.ts";
import { defineComponent } from "./world.ts";

const Counter = defineComponent<{ presses: number; drift: number }>("counter");

/** Counts Space presses, and drifts by a random amount each tick. */
const counting = (drift = 1): GameOptions => ({
  seed: 7,
  setup: (game) => game.world.add(game.world.create(), Counter, { presses: 0, drift: 0 }),
  systems: [
    {
      name: "count",
      run: (game) => {
        const counter = game.world.get(1, Counter);
        if (counter === undefined) return;
        if (game.keyboard.wasPositionPressed("Space")) counter.presses++;
        counter.drift += game.random.nextFloat() * drift;
      },
    },
  ],
});

const space = (type: "down" | "up"): InputEvent => ({
  device: "keyboard",
  type,
  code: "Space",
  key: " ",
});

/** Plays a game for `ticks`, pressing Space at the ticks given, and records it. */
function record(options: GameOptions, ticks: number, presses: number[]): Replay {
  const game = new Game(options);
  const recorder = new ReplayRecorder(game, { seed: options.seed, sceneId: "scene0000001" });
  for (let tick = 0; tick < ticks; tick++) {
    const events = presses.includes(tick)
      ? [space("down")]
      : presses.includes(tick - 1)
        ? [space("up")]
        : [];
    game.step(events);
    recorder.record(events);
  }
  return recorder.finish();
}

describe("recording", () => {
  it("keeps the ticks with input, a checkpoint every 60 ticks before the last, and the hash", () => {
    const replay = record(counting(), 120, [10, 70]);
    expect(replay.inputs.map((input) => input.tick)).toEqual([10, 11, 70, 71]);
    expect(replay.checkpoints).toHaveLength(1);
    expect(replay).toMatchObject({ seed: 7, sceneId: "scene0000001", ticks: 120 });
    expect(replay.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(record(counting(), 121, []).checkpoints).toHaveLength(2);
  });

  it("starts at the first tick, and needs at least one", () => {
    const game = new Game(counting());
    expect(() => new ReplayRecorder(game, { seed: 7, sceneId: "s" }).finish()).toThrow(
      "at least one tick",
    );
    game.step();
    expect(() => new ReplayRecorder(game, { seed: 7, sceneId: "s" })).toThrow(
      "from its first tick; this one is at 1",
    );
  });

  it("refuses a tick recorded twice or skipped", () => {
    const game = new Game(counting());
    const recorder = new ReplayRecorder(game, { seed: 7, sceneId: "s" });
    expect(() => recorder.record([])).toThrow("got tick -1 after tick -1");
    game.step();
    recorder.record([]);
    expect(() => recorder.record([])).toThrow("got tick 0 after tick 0");
    game.step();
    game.step();
    expect(() => recorder.record([])).toThrow("got tick 2 after tick 0");
  });
});

describe("replaying", () => {
  it("reaches the recorded hashes", () => {
    const replay = record(counting(), 200, [5, 100]);
    const result = runReplay(new Game(counting()), replay);
    expect(result.divergedAt).toBeUndefined();
    expect(result.replay).toEqual(replay);
  });

  it("finds the first checkpoint after which the game differs", () => {
    const replay = record(counting(), 200, [130]);
    // The game changes at tick 130: its state first differs after tick 180.
    const changed = counting();
    const run = changed.systems[0]?.run;
    const systems = [
      {
        name: "count",
        run: (game: Game) => {
          run?.(game);
          if (game.tick >= 130) {
            const counter = game.world.get(1, Counter);
            if (counter !== undefined) counter.presses += 1;
          }
        },
      },
    ];
    expect(runReplay(new Game({ ...changed, systems }), replay).divergedAt).toBe(180);
    const late = record(counting(), 200, []);
    const lastTicks = {
      ...changed,
      systems: [
        {
          name: "count",
          run: (game: Game) => {
            run?.(game);
            if (game.tick === 190) game.random.nextFloat();
          },
        },
      ],
    };
    expect(runReplay(new Game(lastTicks), late).divergedAt).toBe(200);
  });

  it("gives the hashes of a replay that has none yet, without a verdict", () => {
    const replay = record(counting(), 90, [3]);
    const draft = { ...replay, hash: null, checkpoints: [] };
    const result = runReplay(new Game(counting()), draft);
    expect(result.divergedAt).toBeUndefined();
    expect(result.replay.hash).toBe(replay.hash);
  });

  it("refuses inputs outside the run, and events that are not input events", () => {
    const replay = record(counting(), 10, [2]);
    expect(() =>
      runReplay(new Game(counting()), {
        ...replay,
        inputs: [{ tick: 10, events: [space("down")] }],
      }),
    ).toThrow("it runs ticks 0 to 9");
    const bad = { tick: 1, events: [{ device: "mouse" }] } as unknown as Replay["inputs"][number];
    expect(() => runReplay(new Game(counting()), { ...replay, inputs: [bad] })).toThrow(
      "Unknown input device",
    );
  });
});
