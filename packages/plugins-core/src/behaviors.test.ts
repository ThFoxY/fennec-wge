import {
  createGame,
  type Entity,
  type EventValue,
  type Game,
  type GameBehavior,
  type GameData,
  type GameInstance,
  type InputEvent,
  type PairCondition,
  Position,
  SceneInstance,
  TICK_SECONDS,
} from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import {
  EightDirectionBehavior,
  EightDirectionState,
  PlatformBehavior,
  PlatformState,
} from "./character-behaviors.ts";
import { CORE_BEHAVIOR_TYPES, CORE_OBJECT_TYPES } from "./index.ts";
import { POSITION_CONDITIONS } from "./position-events.ts";
import { SolidBehavior } from "./solid-movement.ts";

const plain = (path: string, width: number, height: number) => ({
  path,
  settings: { filtering: "project" as const, grid: null },
  width,
  height,
});

const active = (id: string, name: string, behaviors: readonly GameBehavior[]) => ({
  id,
  name,
  type: "fennec.active",
  properties: {
    animations: { idle: { fps: 1, frames: [{ image: "box.png" }], loop: true } },
    startAnimation: "idle",
  },
  behaviors,
});

const backdrop = (id: string, name: string, image: string) => ({
  id,
  name,
  type: "fennec.backdrop",
  properties: { image },
  behaviors: [{ name: "Solid", type: "fennec.solid", properties: {} }],
});

/** A level: 16-pixel boxes, a floor 160 pixels wide at y 100, and 16-pixel walls. */
function level(
  instances: [objectId: string, x: number, y: number][],
  heroBehavior: Readonly<Record<string, number | boolean>> = {},
): GameData {
  return {
    manifest: {
      name: "Test",
      startSceneId: "scene0000001",
      settings: { width: 320, height: 180, textureFiltering: "pixel" },
    },
    objects: [
      active("hero00000001", "Hero", [
        { name: "Platform", type: "fennec.platform", properties: heroBehavior },
      ]),
      active("walker000001", "Walker", [
        { name: "Moves", type: "fennec.eight-direction", properties: heroBehavior },
      ]),
      backdrop("floor0000001", "Floor", "floor.png"),
      backdrop("wall00000001", "Wall", "box.png"),
    ],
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
        instances: instances.map(
          ([objectId, x, y], index): GameInstance => ({
            id: `instance${String(index).padStart(4, "0")}`,
            objectId,
            layerId: "layer0000001",
            x,
            y,
          }),
        ),
      },
    ],
    images: [plain("box.png", 16, 16), plain("floor.png", 160, 16)],
  };
}

const HERO = "hero00000001";
const WALKER = "walker000001";
const FLOOR = "floor0000001";
const WALL = "wall00000001";

function start(data: GameData): { game: Game; entity: Entity } {
  const game = createGame({
    data,
    objectTypes: CORE_OBJECT_TYPES,
    behaviorTypes: CORE_BEHAVIOR_TYPES,
    seed: 1,
  });
  const entity = game.world
    .query(SceneInstance)
    .find((candidate) =>
      [HERO, WALKER].includes(game.world.get(candidate, SceneInstance)?.objectId ?? ""),
    ) as Entity;
  return { game, entity };
}

const key = (type: "down" | "up", code: string): InputEvent => ({
  device: "keyboard",
  type,
  code,
  key: code,
});

function position(game: Game, entity: Entity): { x: number; y: number } {
  const { x, y } = game.world.get(entity, Position) ?? { x: Number.NaN, y: Number.NaN };
  return { x, y };
}

function steps(game: Game, count: number, events: InputEvent[] = []): void {
  game.step(events);
  for (let tick = 1; tick < count; tick++) game.step();
}

describe("the platform behavior", () => {
  it("falls and lands exactly on a solid, then stays on it", () => {
    const { game, entity } = start(
      level([
        [HERO, 20, 40],
        [FLOOR, 0, 100],
      ]),
    );
    steps(game, 60);
    expect(position(game, entity)).toEqual({ x: 20, y: 84 });
    expect(game.world.get(entity, PlatformState)).toMatchObject({ onFloor: true, speedY: 0 });
    steps(game, 60);
    expect(position(game, entity).y).toBe(84);
  });

  it("lands on a wall widened into a floor, longer than the collision grid's rows", () => {
    const data = level([
      [HERO, 20_000, 40],
      [WALL, 0, 100],
    ]);
    const scenes = data.scenes.map((scene) => ({
      ...scene,
      instances: scene.instances.map((instance) =>
        instance.objectId === WALL ? { ...instance, width: 30_000, height: 8 } : instance,
      ),
    }));
    const { game, entity } = start({ ...data, scenes });
    steps(game, 60);
    expect(position(game, entity)).toEqual({ x: 20_000, y: 84 });
  });

  it("jumps when the key is pressed on the floor, about 50 pixels high, and lands", () => {
    const { game, entity } = start(
      level([
        [HERO, 20, 84],
        [FLOOR, 0, 100],
      ]),
    );
    game.step([key("down", "Space")]);
    expect(game.world.get(entity, PlatformState)).toMatchObject({ onFloor: false });
    let highest = 84;
    for (let tick = 0; tick < 60; tick++) {
      game.step();
      highest = Math.min(highest, position(game, entity).y);
    }
    expect(84 - highest).toBeGreaterThan(45);
    expect(84 - highest).toBeLessThan(55);
    expect(position(game, entity).y).toBe(84);
    // Holding the key does not jump again.
    steps(game, 10);
    expect(game.world.get(entity, PlatformState)?.onFloor).toBe(true);
  });

  it("does not jump in the air, and stops its rise under a ceiling", () => {
    const { game, entity } = start(
      level([
        [HERO, 20, 84],
        [FLOOR, 0, 100],
        [WALL, 20, 60],
      ]),
    );
    game.step([key("down", "KeyW")]);
    steps(game, 30);
    expect(position(game, entity).y).toBe(84);
    const air = start(
      level([
        [HERO, 20, 0],
        [FLOOR, 0, 100],
      ]),
    );
    air.game.step([key("down", "Space")]);
    expect(air.game.world.get(air.entity, PlatformState)?.speedY).toBeGreaterThan(0);
  });

  it("runs, and stops against a wall however fast it goes", () => {
    const data = level(
      [
        [HERO, 20, 84],
        [FLOOR, 0, 100],
        [WALL, 100, 84],
      ],
      {
        maxSpeed: 100_000,
        acceleration: 100_000,
      },
    );
    const { game, entity } = start(data);
    // By the third tick it moves over 80 pixels at once, past the whole wall.
    steps(game, 5, [key("down", "ArrowRight")]);
    expect(position(game, entity).x).toBe(84);
    expect(game.world.get(entity, PlatformState)?.speedX).toBe(0);
  });

  it("accelerates to its top speed, and slows down once released", () => {
    const { game, entity } = start(
      level([
        [HERO, 0, 84],
        [FLOOR, 0, 100],
      ]),
    );
    steps(game, 30, [key("down", "KeyD")]);
    expect(game.world.get(entity, PlatformState)?.speedX).toBe(120);
    game.step([key("up", "KeyD")]);
    expect(game.world.get(entity, PlatformState)?.speedX).toBeCloseTo(120 - 1000 * TICK_SECONDS);
    steps(game, 10);
    expect(game.world.get(entity, PlatformState)?.speedX).toBe(0);
  });

  it("gets out of a solid it starts in", () => {
    const { game, entity } = start(
      level([
        [HERO, 92, 84],
        [FLOOR, 0, 100],
        [WALL, 100, 84],
      ]),
    );
    steps(game, 30, [key("down", "ArrowRight")]);
    expect(position(game, entity).x).toBeGreaterThan(116);
  });

  it("answers its conditions, and obeys its actions and simulated controls", () => {
    const { game, entity } = start(
      level(
        [
          [HERO, 20, 84],
          [FLOOR, 0, 100],
        ],
        { defaultControls: false },
      ),
    );
    const condition = (name: string) => {
      const found = PlatformBehavior.conditions?.[name];
      return found !== undefined && "test" in found && found.test(game, entity, []);
    };
    const act = (name: string, args: EventValue[] = []) =>
      PlatformBehavior.actions?.[name]?.run(game, entity, args);
    const value = (name: string) => PlatformBehavior.values?.[name]?.get(game, entity, []);
    game.step([key("down", "Space"), key("down", "ArrowRight")]);
    expect(condition("isOnFloor")).toBe(true);
    expect(condition("isMoving")).toBe(false);
    act("setJumpSpeed", [600]);
    act("setGravity", [-5]);
    expect(game.world.get(entity, PlatformState)).toMatchObject({ jumpSpeed: 600, gravity: 0 });
    act("setGravity", [900]);
    act("simulateControl", ["jump"]);
    act("simulateControl", ["right"]);
    act("setMaxSpeed", [60]);
    game.step();
    expect(condition("isJumping")).toBe(true);
    expect(value("speedY")).toBeLessThan(0);
    expect(value("speedX")).toBeGreaterThan(0);
    steps(game, 50);
    expect(condition("isFalling")).toBe(true);
    act("stop");
    expect([value("speedX"), value("speedY")]).toEqual([0, 0]);
  });
});

describe("the 8-direction behavior", () => {
  it("moves as fast on a diagonal as straight, and stops at solids", () => {
    const { game, entity } = start(level([[WALKER, 100, 100]]));
    steps(game, 30, [key("down", "ArrowRight"), key("down", "ArrowDown")]);
    const state = game.world.get(entity, EightDirectionState);
    expect(Math.hypot(state?.speedX ?? 0, state?.speedY ?? 0)).toBeCloseTo(120);
    const walled = start(
      level([
        [WALKER, 0, 0],
        [WALL, 40, 8],
        [WALL, 40, 24],
        [FLOOR, 0, 40],
      ]),
    );
    steps(walled.game, 60, [key("down", "KeyD"), key("down", "KeyS")]);
    expect(position(walled.game, walled.entity)).toEqual({ x: 24, y: 24 });
  });

  it("slides along a wall it walks into at an angle", () => {
    const { game, entity } = start(
      level([
        [WALKER, 0, 0],
        [FLOOR, 0, 30],
      ]),
    );
    steps(game, 30, [key("down", "ArrowRight"), key("down", "ArrowDown")]);
    expect(position(game, entity).y).toBe(14);
    expect(position(game, entity).x).toBeGreaterThan(20);
  });

  it("follows simulated controls only, without default controls", () => {
    const { game, entity } = start(level([[WALKER, 100, 100]], { defaultControls: false }));
    steps(game, 10, [key("down", "ArrowLeft")]);
    expect(position(game, entity)).toEqual({ x: 100, y: 100 });
    EightDirectionBehavior.actions?.["simulateControl"]?.run(game, entity, ["up"]);
    game.step();
    expect(position(game, entity).y).toBeLessThan(100);
  });
});

describe("behavior properties", () => {
  it("take their defaults, and report wrong values", () => {
    expect(PlatformBehavior.parse({}, { images: new Map() })).toEqual({
      ok: true,
      properties: {
        maxSpeed: 120,
        acceleration: 1000,
        deceleration: 1000,
        defaultControls: true,
        gravity: 900,
        jumpSpeed: 300,
        maxFallSpeed: 500,
      },
    });
    expect(
      EightDirectionBehavior.parse(
        { maxSpeed: -1, defaultControls: 1, speed: 3 },
        { images: new Map() },
      ),
    ).toEqual({
      ok: false,
      issues: [
        {
          path: [],
          message: 'Unknown key "speed". Remove it or fix its spelling',
          code: "invalid-value",
        },
        {
          path: ["maxSpeed"],
          message: "Expected a number above 0 and at most 100000",
          code: "invalid-value",
        },
        { path: ["defaultControls"], message: "Expected true or false", code: "invalid-value" },
      ],
    });
    expect(SolidBehavior.parse({ solid: true }, { images: new Map() }).ok).toBe(false);
  });
});

describe("collidesWith", () => {
  it("pairs the instances whose pictures overlap", () => {
    const { game } = start(
      level([
        [WALKER, 0, 0],
        [WALL, 10, 10],
        [WALL, 16, 0],
        [WALL, 50, 0],
      ]),
    );
    const [walker, ...walls] = game.world.query(SceneInstance) as [Entity, ...Entity[]];
    const condition = POSITION_CONDITIONS["collidesWith"] as PairCondition;
    expect([...condition.pairs(game, [walker], walls, [])]).toEqual([[walker, walls[0]]]);
  });
});
