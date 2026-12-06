import {
  checkObjectProperties,
  createGame,
  type GameData,
  type ImageSettings,
  type JsonValue,
  Sprite,
} from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import { ActiveObject, Animation, playAnimation } from "./active.ts";
import { CORE_OBJECT_TYPES } from "./index.ts";

const RUN_SHEET: ImageSettings = {
  filtering: "pixel",
  grid: {
    cellWidth: 32,
    cellHeight: 32,
    columns: 4,
    rows: 1,
    offsetX: 0,
    offsetY: 0,
    spacingX: 0,
    spacingY: 0,
  },
};

const IMAGES = new Map<string, ImageSettings>([
  ["assets/run.png", RUN_SHEET],
  ["assets/idle-0.png", { filtering: "project", grid: null }],
  ["assets/idle-1.png", { filtering: "project", grid: null }],
]);

/** Run: 4 cells of a sheet at 10 frames per second. Idle: 2 plain images at 4. */
const HERO = {
  animations: {
    idle: {
      fps: 4,
      frames: [{ image: "assets/idle-0.png" }, { image: "assets/idle-1.png" }],
      loop: true,
    },
    run: {
      fps: 10,
      frames: [0, 1, 2, 3].map((cell) => ({ image: "assets/run.png", cell })),
      loop: true,
    },
    jump: {
      fps: 30,
      frames: [0, 1].map((cell) => ({ image: "assets/run.png", cell })),
      loop: false,
    },
  },
  startAnimation: "run",
};

function parse(properties: Readonly<Record<string, JsonValue>>) {
  return ActiveObject.parse(properties, { images: IMAGES });
}

function issuesOf(properties: Readonly<Record<string, JsonValue>>): string[] {
  const result = parse(properties);
  return result.ok
    ? []
    : result.issues.map((issue) => `${issue.path.join(".")}: ${issue.message} (${issue.code})`);
}

function gameData(properties: Readonly<Record<string, JsonValue>>): GameData {
  return {
    manifest: {
      name: "Test",
      startSceneId: "scene0000001",
      settings: { width: 320, height: 180, textureFiltering: "pixel" },
    },
    objects: [{ id: "hero00000001", name: "Hero", type: "fennec.active", properties }],
    scenes: [
      {
        definition: {
          id: "scene0000001",
          name: "Main",
          width: 320,
          height: 180,
          backgroundColor: "#000000",
          layers: [{ id: "layer0000001", name: "Main" }],
        },
        instances: [
          { id: "instance0001", objectId: "hero00000001", layerId: "layer0000001", x: 0, y: 0 },
        ],
      },
    ],
    images: [...IMAGES].map(([path, settings]) => ({ path, settings })),
  };
}

describe("ActiveObject.parse", () => {
  it("reads animations made of grid cells, plain images, or both", () => {
    const result = parse(HERO);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.properties.startAnimation).toBe("run");
    expect([...result.properties.animations.keys()]).toEqual(["idle", "run", "jump"]);
    expect(result.properties.animations.get("idle")).toEqual({
      fps: 4,
      loop: true,
      frames: [
        { image: "assets/idle-0.png", cell: null },
        { image: "assets/idle-1.png", cell: null },
      ],
    });
    const mixed = parse({
      animations: {
        mixed: {
          fps: 1,
          loop: true,
          frames: [{ image: "assets/idle-0.png" }, { image: "assets/run.png", cell: 3 }],
        },
      },
      startAnimation: "mixed",
    });
    expect(mixed.ok).toBe(true);
  });

  it("reports every problem, with its path", () => {
    expect(
      issuesOf({
        animations: {
          "": { fps: 1, loop: true, frames: [{ image: "assets/idle-0.png" }] },
          slow: {
            fps: 0,
            loop: "yes",
            frames: [{ image: "assets/gone.png" }, { image: "assets/run.png", cell: 9 }],
          },
          empty: { fps: 1, loop: true, frames: [] },
          odd: { fps: 1, loop: true },
          bad: 3,
        },
        startAnimation: "walk",
      }),
    ).toEqual([
      "animations.: Expected a name of 1 to 64 characters (invalid-value)",
      "animations.slow.fps: Expected a number above 0 and at most 1000 (invalid-value)",
      "animations.slow.loop: Expected true or false (invalid-value)",
      "animations.slow.frames.0.image: There is no image assets/gone.png in the project. Images go in assets/ (broken-reference)",
      'animations.slow.frames.1.cell: assets/run.png is a grid of 4 cells: give "cell", a whole number from 0 to 3 (invalid-value)',
      "animations.empty.frames: Expected a list of at least one frame [ … ] (invalid-value)",
      'animations.odd: Missing key "frames" (invalid-value)',
      "animations.bad: Expected a JSON object { … } (invalid-value)",
      'startAnimation: There is no animation named "walk" (invalid-value)',
    ]);
  });

  it("reports missing or wrong keys at the top", () => {
    expect(issuesOf({})).toEqual([
      ': Missing key "animations" (invalid-value)',
      ': Missing key "startAnimation" (invalid-value)',
    ]);
    expect(issuesOf({ animations: [], startAnimation: "" })).toEqual([
      "animations: Expected a JSON object { … } of animations, by name (invalid-value)",
      "startAnimation: Expected a name of 1 to 64 characters (invalid-value)",
    ]);
    expect(issuesOf({ animations: {}, startAnimation: "run" })).toEqual([
      "animations: An Active needs at least one animation (invalid-value)",
    ]);
    expect(issuesOf({ ...HERO, speed: 3 })).toEqual([
      ': Unknown key "speed". Remove it or fix its spelling (invalid-value)',
    ]);
    expect(issuesOf({ animations: { run: HERO.animations.run }, startAnimation: 4 })).toEqual([
      "startAnimation: Expected a name of 1 to 64 characters (invalid-value)",
    ]);
  });

  it("is what checkObjectProperties uses for fennec.active", () => {
    const object = { id: "hero00000001", name: "Hero", type: "fennec.active", properties: {} };
    expect(checkObjectProperties(CORE_OBJECT_TYPES, object, IMAGES)).toHaveLength(2);
  });
});

describe("Active animations", () => {
  it("start on the first frame of the start animation", () => {
    const game = createGame({ data: gameData(HERO), objectTypes: CORE_OBJECT_TYPES, seed: 1 });
    expect(game.world.get(2, Sprite)).toEqual({ image: "assets/run.png", cell: 0, flipX: false });
    expect(game.world.get(2, Animation)).toEqual({
      name: "run",
      ticks: 0,
      frame: 0,
      finished: false,
    });
  });

  it("move on at their speed in frames per second, and loop", () => {
    const game = createGame({ data: gameData(HERO), objectTypes: CORE_OBJECT_TYPES, seed: 1 });
    const cells: (number | null | undefined)[] = [];
    for (let tick = 0; tick < 26; tick++) {
      game.step();
      cells.push(game.world.get(2, Sprite)?.cell);
    }
    // 10 frames per second at 60 ticks per second: 6 ticks per frame.
    expect(cells).toEqual([
      ...[0, 0, 0, 0, 0, 0],
      ...[1, 1, 1, 1, 1, 1],
      ...[2, 2, 2, 2, 2, 2],
      ...[3, 3, 3, 3, 3, 3],
      ...[0, 0],
    ]);
  });

  it("stop on the last frame when they do not loop, and say they are finished", () => {
    const game = createGame({
      data: gameData({ ...HERO, startAnimation: "jump" }),
      objectTypes: CORE_OBJECT_TYPES,
      seed: 1,
    });
    const states: string[] = [];
    for (let tick = 0; tick < 6; tick++) {
      game.step();
      const animation = game.world.get(2, Animation);
      states.push(`${animation?.frame}${animation?.finished ? " finished" : ""}`);
    }
    // 30 frames per second: 2 ticks per frame.
    expect(states).toEqual(["0", "0", "1", "1", "1 finished", "1 finished"]);
  });

  it("change with playAnimation, which restarts only a different animation", () => {
    const game = createGame({
      data: gameData(HERO),
      objectTypes: CORE_OBJECT_TYPES,
      seed: 1,
      systems: [
        {
          name: "switch",
          run: (current) => {
            if (current.tick === 3) playAnimation(current.world, 2, "idle");
            if (current.tick === 4) playAnimation(current.world, 2, "idle");
          },
        },
      ],
    });
    for (let tick = 0; tick < 5; tick++) game.step();
    expect(game.world.get(2, Sprite)).toEqual({
      image: "assets/idle-0.png",
      cell: null,
      flipX: false,
    });
    expect(game.world.get(2, Animation)).toEqual({
      name: "idle",
      ticks: 2,
      frame: 0,
      finished: false,
    });
  });

  it("ignore playAnimation on an entity with no animation", () => {
    const game = createGame({ data: gameData(HERO), objectTypes: CORE_OBJECT_TYPES, seed: 1 });
    playAnimation(game.world, 1, "idle");
    expect(game.world.get(1, Animation)).toBeUndefined();
  });

  it("stop the game on an animation the object does not have", () => {
    const game = createGame({
      data: gameData(HERO),
      objectTypes: CORE_OBJECT_TYPES,
      seed: 1,
      systems: [{ name: "bad", run: (current) => playAnimation(current.world, 2, "fly") }],
    });
    expect(() => game.step()).toThrow(
      'The Active "instance0001" has no animation named "fly". Its animations: idle, run, jump',
    );
  });

  it("skip an entity that has an animation but no Active object", () => {
    const game = createGame({ data: gameData(HERO), objectTypes: CORE_OBJECT_TYPES, seed: 1 });
    const stray = game.world.create();
    game.world.add(stray, Animation, { name: "run", ticks: 0, frame: 0, finished: false });
    game.world.add(stray, Sprite, { image: "assets/run.png", cell: 0, flipX: false });
    game.step();
    expect(game.world.get(stray, Animation)?.ticks).toBe(0);
  });

  it("give the same state hash on every run", () => {
    const run = (): string => {
      const game = createGame({ data: gameData(HERO), objectTypes: CORE_OBJECT_TYPES, seed: 3 });
      for (let tick = 0; tick < 100; tick++) game.step();
      return game.hash();
    };
    expect(run()).toBe(run());
  });
});
