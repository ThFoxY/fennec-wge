import {
  Camera,
  createGame,
  type EventMemberInfo,
  type EventValue,
  type Game,
  type GameData,
  type InputEvent,
  Position,
  Sprite,
  sceneEntity,
} from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import { ActiveObject, Animation } from "./active.ts";
import { BackdropObject } from "./backdrop.ts";
import { CORE_EVENT_PROVIDERS, CORE_OBJECT_TYPES } from "./index.ts";
import { KEYBOARD_EVENTS } from "./keyboard-events.ts";
import {
  INSTANCE_ACTIONS,
  POSITION_ACTIONS,
  POSITION_CONDITIONS,
  POSITION_VALUES,
} from "./position-events.ts";
import { SCENE_EVENTS } from "./scene-events.ts";

const DATA: GameData = {
  manifest: {
    name: "Test",
    startSceneId: "scene0000001",
    settings: { width: 100, height: 100, textureFiltering: "pixel" },
  },
  objects: [
    {
      id: "hero00000001",
      name: "Hero",
      type: "fennec.active",
      properties: {
        animations: {
          idle: { fps: 1, frames: [{ image: "assets/hero.png" }], loop: true },
          wave: { fps: 60, frames: [{ image: "assets/hero.png" }], loop: false },
        },
        startAnimation: "idle",
      },
    },
  ],
  scenes: [
    {
      definition: {
        id: "scene0000001",
        name: "Main",
        width: 200,
        height: 150,
        backgroundColor: "#000000",
        layers: [{ id: "layer0000001", name: "Main" }],
      },
      instances: [
        { id: "instance0001", objectId: "hero00000001", layerId: "layer0000001", x: 10, y: 20 },
      ],
    },
  ],
  images: [{ path: "assets/hero.png", settings: { filtering: "project", grid: null } }],
};

/** A game with one hero, entity 2 (the scene is entity 1). */
function start(): { game: Game; hero: number } {
  const game = createGame({ data: DATA, objectTypes: CORE_OBJECT_TYPES, seed: 1 });
  return { game, hero: game.world.query(Position)[0] as number };
}

const ACTIONS = ActiveObject.actions ?? {};
const CONDITIONS = ActiveObject.conditions ?? {};

function act(game: Game, entity: number, name: string, args: readonly EventValue[]): void {
  ACTIONS[name]?.run(game, entity, args);
}

function test(game: Game, entity: number, name: string, args: readonly EventValue[]): boolean {
  const condition = CONDITIONS[name];
  return condition !== undefined && "test" in condition && condition.test(game, entity, args);
}

const key = (type: "down" | "up", code: string, character: string): InputEvent => ({
  device: "keyboard",
  type,
  code,
  key: character,
});

describe("declarations", () => {
  type Members = Readonly<Record<string, EventMemberInfo>> | undefined;
  const all: [string, Members][] = [
    ...CORE_OBJECT_TYPES.flatMap((type): [string, Members][] => [
      [type.type, type.conditions],
      [type.type, type.actions],
      [type.type, type.values],
    ]),
    ...CORE_EVENT_PROVIDERS.flatMap((provider): [string, Members][] => [
      [provider.name, provider.conditions],
      [provider.name, provider.actions],
    ]),
  ];

  it("give every member a camelCase name, a sentence and described parameters", () => {
    for (const [owner, members] of all) {
      for (const [name, member] of Object.entries(members ?? {})) {
        expect(name, owner).toMatch(/^[a-z][A-Za-z0-9]*$/);
        expect(member.description, `${owner}.${name}`).toMatch(/^[A-Z].*[.?]$/);
        for (const parameter of member.parameters) {
          expect(parameter.name).toMatch(/^[a-z][A-Za-z0-9]*$/);
          expect(parameter.description).toMatch(/^[A-Z"a-z].*\.$/);
        }
      }
    }
  });

  it("give both built-in objects the position members", () => {
    for (const type of [ActiveObject, BackdropObject]) {
      expect(type.conditions).toMatchObject(POSITION_CONDITIONS);
      expect(type.actions).toMatchObject({ ...POSITION_ACTIONS, ...INSTANCE_ACTIONS });
      expect(type.values).toBe(POSITION_VALUES);
    }
  });
});

describe("position members", () => {
  it("compare x and y with every operator", () => {
    const { game, hero } = start();
    const cases: [string, number, boolean][] = [
      ["=", 10, true],
      ["!=", 10, false],
      ["<", 11, true],
      ["<=", 10, true],
      [">", 10, false],
      [">=", 10, true],
    ];
    for (const [operator, value, expected] of cases) {
      expect(test(game, hero, "compareX", [operator, value]), operator).toBe(expected);
    }
    expect(test(game, hero, "compareY", [">", 19])).toBe(true);
  });

  it("set, move and move at a speed per second", () => {
    const { game, hero } = start();
    act(game, hero, "setPosition", [50, 60]);
    act(game, hero, "moveBy", [-5, 5]);
    expect(game.world.get(hero, Position)).toEqual({ x: 45, y: 65 });
    for (let tick = 0; tick < 60; tick++) act(game, hero, "moveAtSpeed", [60, -30]);
    expect(game.world.get(hero, Position)?.x).toBeCloseTo(105);
    expect(game.world.get(hero, Position)?.y).toBeCloseTo(35);
  });

  it("keep an instance's box inside the scene", () => {
    const { game, hero } = start();
    act(game, hero, "setPosition", [-4, 400]);
    act(game, hero, "keepInScene", [16, 16]);
    expect(game.world.get(hero, Position)).toEqual({ x: 0, y: 134 });
    act(game, hero, "setPosition", [500, -1]);
    act(game, hero, "keepInScene", [16, 16]);
    expect(game.world.get(hero, Position)).toEqual({ x: 184, y: 0 });
  });

  it("center the camera on an instance", () => {
    const { game, hero } = start();
    act(game, hero, "centerCamera", [8, 4]);
    expect(game.world.get(sceneEntity(game.world) as number, Camera)).toEqual({ x: 18, y: 24 });
  });

  it("do nothing to the scene in a world with none", () => {
    const { game, hero } = start();
    game.world.destroy(sceneEntity(game.world) as number);
    act(game, hero, "setPosition", [-4, 0]);
    act(game, hero, "keepInScene", [16, 16]);
    act(game, hero, "centerCamera", [0, 0]);
    expect(game.world.get(hero, Position)).toEqual({ x: -4, y: 0 });
  });

  it("name the entity that has no position", () => {
    const { game, hero } = start();
    game.world.remove(hero, Position);
    expect(() => act(game, hero, "moveBy", [1, 1])).toThrow(`The entity ${hero} has no position`);
  });
});

describe("Active members", () => {
  it("flip the sprite and tell whether it is flipped", () => {
    const { game, hero } = start();
    expect(test(game, hero, "isFlipped", [])).toBe(false);
    act(game, hero, "setFlipped", [true]);
    expect(game.world.get(hero, Sprite)?.flipX).toBe(true);
    expect(test(game, hero, "isFlipped", [])).toBe(true);
  });

  it("play an animation and tell which one plays and when it ends", () => {
    const { game, hero } = start();
    expect(test(game, hero, "animationIs", ["idle"])).toBe(true);
    act(game, hero, "playAnimation", ["wave"]);
    expect(test(game, hero, "animationIs", ["wave"])).toBe(true);
    expect(test(game, hero, "animationFinished", [])).toBe(false);
    game.step();
    game.step();
    expect(game.world.get(hero, Animation)?.finished).toBe(true);
    expect(test(game, hero, "animationFinished", [])).toBe(true);
  });
});

describe("Keyboard and Scene", () => {
  const condition = (name: string) => {
    const found = KEYBOARD_EVENTS.conditions?.[name];
    if (found === undefined) throw new Error(name);
    return found;
  };

  it("read keys by position and by character", () => {
    const { game } = start();
    game.step([key("down", "KeyW", "z")]);
    expect(condition("keyHeldByPosition").test(game, ["KeyW"])).toBe(true);
    expect(condition("keyPressedByPosition").test(game, ["KeyW"])).toBe(true);
    expect(condition("keyHeldByCharacter").test(game, ["Z"])).toBe(true);
    expect(condition("keyPressedByCharacter").test(game, ["z"])).toBe(true);
    expect(condition("keyHeldByCharacter").test(game, ["w"])).toBe(false);
    game.step([key("up", "KeyW", "z")]);
    expect(condition("keyReleasedByPosition").test(game, ["KeyW"])).toBe(true);
    expect(condition("keyReleasedByCharacter").test(game, ["z"])).toBe(true);
    expect(condition("keyHeldByPosition").test(game, ["KeyW"])).toBe(false);
  });

  it("tell the scene's first tick", () => {
    const { game } = start();
    const justStarted = SCENE_EVENTS.conditions?.["justStarted"];
    const seen: boolean[] = [];
    for (let tick = 0; tick < 2; tick++) {
      seen.push(justStarted?.test(game, []) ?? false);
      game.step();
    }
    expect(seen).toEqual([true, false]);
  });
});

describe("isNear, x, y and destroy", () => {
  const scene = DATA.scenes[0] as GameData["scenes"][number];
  const data: GameData = {
    ...DATA,
    scenes: [
      {
        ...scene,
        instances: [
          ...scene.instances,
          { id: "instance0002", objectId: "hero00000001", layerId: "layer0000001", x: 13, y: 24 },
          { id: "instance0003", objectId: "hero00000001", layerId: "layer0000001", x: 90, y: 20 },
        ],
      },
    ],
  };

  it("measures the distance between positions, never to the instance itself", () => {
    const game = createGame({ data, objectTypes: CORE_OBJECT_TYPES, seed: 1 });
    const [first, second, third] = game.world.query(Position) as [number, number, number];
    expect(test(game, first, "isNear", [[first, second, third], 5])).toBe(true);
    expect(test(game, first, "isNear", [[first, second, third], 4.9])).toBe(false);
    expect(test(game, first, "isNear", [[first], 1000])).toBe(false);
    expect(test(game, third, "isNear", [[first, second], 80])).toBe(true);
    expect(test(game, third, "isNear", [[first, second], 77])).toBe(false);
    expect(test(game, third, "isNear", [[], 1000])).toBe(false);
    expect(test(game, first, "isNear", [[first, second, third], -5])).toBe(false);
  });

  it("read x and y, and destroy an instance", () => {
    const game = createGame({ data, objectTypes: CORE_OBJECT_TYPES, seed: 1 });
    const [first] = game.world.query(Position) as [number];
    expect(POSITION_VALUES["x"]?.get(game, first, [])).toBe(10);
    expect(POSITION_VALUES["y"]?.get(game, first, [])).toBe(20);
    act(game, first, "destroy", []);
    expect(game.world.isAlive(first)).toBe(false);
    const wall = BackdropObject.actions?.["destroy"];
    expect(wall).toBe(INSTANCE_ACTIONS["destroy"]);
  });
});
