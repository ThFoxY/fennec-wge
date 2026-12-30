import { describe, expect, it } from "vitest";
import type { GameData, ImageSettings } from "./game-data.ts";
import { type BehaviorType, checkObjectProperties, type ObjectType } from "./object-type.ts";
import {
  Camera,
  createGame,
  GameDataError,
  GameVariablesHolder,
  gameVariablesEntity,
  Size as InstanceSize,
  Position,
  Scene,
  SceneInstance,
  sceneEntity,
  Variables,
} from "./scene.ts";
import { defineComponent } from "./world.ts";

const Size = defineComponent<{ size: number }>("test.size");

/** A test type: a box with a size, which grows by one each tick. */
const BOX: ObjectType<{ size: number }> = {
  type: "test.box",
  parse(properties, { images }) {
    const size = properties["size"];
    if (typeof size !== "number") {
      return {
        ok: false,
        issues: [{ path: ["size"], message: "Expected a number", code: "invalid-value" }],
      };
    }
    const image = properties["image"];
    if (typeof image === "string" && !images.has(image)) {
      return {
        ok: false,
        issues: [{ path: ["image"], message: "No such image", code: "broken-reference" }],
      };
    }
    return { ok: true, properties: { size } };
  },
  create(world, entity, properties) {
    world.add(entity, Size, { size: properties.size });
  },
  systems: (objects) => [
    {
      name: "test.box.grow",
      run: (game) => {
        for (const entity of game.world.query(Size, SceneInstance)) {
          const box = game.world.get(entity, Size);
          const instance = game.world.get(entity, SceneInstance);
          if (box !== undefined && instance !== undefined && objects.has(instance.objectId)) {
            box.size++;
          }
        }
      },
    },
  ],
};

const DATA: GameData = {
  manifest: {
    name: "Test",
    settings: { width: 320, height: 180, textureFiltering: "pixel" },
    variables: { best: 0 },
  },
  objects: [
    {
      id: "object000001",
      name: "Box",
      type: "test.box",
      properties: { size: 2 },
      variables: { hits: 0, label: "box" },
    },
  ],
  scenes: [
    {
      definition: {
        id: "scene0000001",
        name: "Main",
        width: 640,
        height: 360,
        backgroundColor: "#102030",
        layers: [
          { id: "layer0000001", name: "Back" },
          { id: "layer0000002", name: "Front", followsCamera: false },
        ],
        variables: { score: 0, over: false },
      },
      instances: [
        { id: "instance0001", objectId: "object000001", layerId: "layer0000002", x: 10, y: 20 },
        { id: "instance0002", objectId: "object000001", layerId: "layer0000001", x: 30, y: 40 },
      ],
    },
    {
      definition: {
        id: "scene0000002",
        name: "Empty",
        width: 10,
        height: 10,
        backgroundColor: "#000000",
        layers: [{ id: "layer0000003", name: "Main" }],
      },
      instances: [],
    },
  ],
  images: [{ path: "assets/box.png", settings: { filtering: "project", grid: null } }],
};

describe("createGame", () => {
  it("creates the scene entity first, then one entity per instance, in order", () => {
    const game = createGame({ data: DATA, objectTypes: [BOX], seed: 1 });
    const scene = sceneEntity(game.world);
    expect(scene).toBe(1);
    if (scene === undefined) return;
    expect(game.world.get(scene, Scene)).toEqual({
      id: "scene0000001",
      width: 640,
      height: 360,
      backgroundColor: "#102030",
      layersFollowCamera: [true, false],
    });
    expect(game.world.get(scene, Camera)).toEqual({ x: 160, y: 90 });
    expect(game.world.query(SceneInstance)).toEqual([2, 3]);
    expect(game.world.get(2, SceneInstance)).toEqual({
      id: "instance0001",
      objectId: "object000001",
      layer: 1,
    });
    expect(game.world.get(3, Position)).toEqual({ x: 30, y: 40 });
    expect(game.world.get(3, Size)).toEqual({ size: 2 });
  });

  it("gives the scene, each instance and the game a copy of their variables", () => {
    const game = createGame({ data: DATA, objectTypes: [BOX], seed: 1 });
    const { world } = game;
    expect(world.get(1, Variables)).toEqual({ score: 0, over: false });
    expect(world.get(2, Variables)).toEqual({ hits: 0, label: "box" });
    const holder = gameVariablesEntity(world);
    expect(holder).toBe(4);
    expect(world.has(4, GameVariablesHolder)).toBe(true);
    expect(world.get(4, Variables)).toEqual({ best: 0 });
    (world.get(2, Variables) as { hits: number }).hits = 5;
    expect(world.get(3, Variables)).toEqual({ hits: 0, label: "box" });
    expect(DATA.objects[0]?.variables).toEqual({ hits: 0, label: "box" });
  });

  it("gives an instance its own variables, and its own size if its type can have one", () => {
    const [scene] = DATA.scenes;
    if (scene === undefined) throw new Error("no scene");
    const own = { width: 64, height: 8, variables: { hits: 5 } };
    const instances = scene.instances.map((instance, index) =>
      index === 0 ? { ...instance, ...own } : instance,
    );
    const data = { ...DATA, scenes: [{ ...scene, instances }] };
    const game = createGame({ data, objectTypes: [{ ...BOX, resize: "stretch" }], seed: 1 });
    expect(game.world.get(2, Variables)).toEqual({ hits: 5, label: "box" });
    expect(game.world.get(3, Variables)).toEqual({ hits: 0, label: "box" });
    expect(game.world.get(2, InstanceSize)).toEqual({ width: 64, height: 8, repeat: false });
    expect(game.world.get(3, InstanceSize)).toBeUndefined();
    const fixed = createGame({ data, objectTypes: [BOX], seed: 1 });
    expect(fixed.world.get(2, InstanceSize)).toBeUndefined();
  });

  it("gives no variables to instances of an object that has none", () => {
    const data: GameData = {
      ...DATA,
      manifest: { ...DATA.manifest, variables: {} },
      objects: [{ id: "object000001", name: "Box", type: "test.box", properties: { size: 2 } }],
    };
    const { world } = createGame({ data, objectTypes: [BOX], seed: 1 });
    expect(world.has(2, Variables)).toBe(false);
    expect(world.get(4, Variables)).toEqual({});
    world.destroy(4);
    expect(gameVariablesEntity(world)).toBeUndefined();
  });

  it("runs the game's systems, then each type's systems", () => {
    const order: string[] = [];
    const game = createGame({
      data: DATA,
      objectTypes: [BOX],
      seed: 1,
      systems: [
        { name: "game", run: (current) => order.push(`game ${current.world.get(2, Size)?.size}`) },
      ],
    });
    game.step();
    game.step();
    expect(order).toEqual(["game 2", "game 3"]);
    expect(game.world.get(2, Size)).toEqual({ size: 4 });
  });

  it("starts another scene when asked", () => {
    const game = createGame({ data: DATA, objectTypes: [BOX], seed: 1, sceneId: "scene0000002" });
    expect(game.world.query(SceneInstance)).toEqual([]);
    expect(game.world.query(Scene)).toEqual([1]);
  });

  it("gives the same hash for the same project and seed", () => {
    const run = (): string => {
      const game = createGame({ data: DATA, objectTypes: [BOX], seed: 7 });
      for (let tick = 0; tick < 10; tick++) game.step();
      return game.hash();
    };
    expect(run()).toBe(run());
  });

  it("refuses every object with no type or bad properties, at once", () => {
    const data: GameData = {
      ...DATA,
      objects: [
        { id: "object000001", name: "Box", type: "test.box", properties: { size: "big" } },
        { id: "object000002", name: "Label", type: "test.text", properties: {} },
        {
          id: "object000003",
          name: "Picture",
          type: "test.box",
          properties: { size: 1, image: "assets/gone.png" },
        },
      ],
    };
    expect(() => createGame({ data, objectTypes: [BOX], seed: 1 })).toThrow(GameDataError);
    expect(() => createGame({ data, objectTypes: [BOX], seed: 1 })).toThrow(
      [
        "The project cannot start:",
        '- The object "Box" (test.box): properties.size: Expected a number',
        '- The object "Label" has the type test.text, which no plugin gives. Known types: test.box',
        '- The object "Picture" (test.box): properties.image: No such image',
      ].join("\n"),
    );
    expect(() => createGame({ data, objectTypes: [], seed: 1 })).toThrow("Known types: none");
  });

  it("refuses a scene that does not exist", () => {
    expect(() => createGame({ data: DATA, objectTypes: [BOX], seed: 1, sceneId: "nope" })).toThrow(
      'The project has no scene with the ID "nope"',
    );
  });

  it("refuses a project without a scene", () => {
    const data = { ...DATA, scenes: [] };
    expect(() => createGame({ data, objectTypes: [BOX], seed: 1 })).toThrow(
      "The project has no scene to start with",
    );
  });

  it("refuses an instance whose object or layer does not exist", () => {
    const [scene] = DATA.scenes;
    if (scene === undefined) return;
    const data: GameData = {
      ...DATA,
      scenes: [
        {
          ...scene,
          instances: [
            { id: "instance0009", objectId: "object000001", layerId: "nope", x: 0, y: 0 },
          ],
        },
      ],
    };
    expect(() => createGame({ data, objectTypes: [BOX], seed: 1 })).toThrow(
      'The instance "instance0009" of the scene "Main" uses an object or layer that does not exist',
    );
  });

  it("refuses two object types with one name", () => {
    expect(() => createGame({ data: DATA, objectTypes: [BOX, BOX], seed: 1 })).toThrow(
      "Two object types are named test.box",
    );
  });

  it("describes nested property paths", () => {
    const nested: ObjectType = {
      ...BOX,
      parse: () => ({
        ok: false,
        issues: [{ path: ["frames", 2, "cell"], message: "Too far", code: "invalid-value" }],
      }),
    } as ObjectType;
    expect(() => createGame({ data: DATA, objectTypes: [nested], seed: 1 })).toThrow(
      "properties.frames[2].cell: Too far",
    );
  });
});

describe("sceneEntity", () => {
  it("is undefined in a world with no scene", () => {
    const game = createGame({ data: DATA, objectTypes: [BOX], seed: 1, sceneId: "scene0000002" });
    game.world.destroy(1);
    expect(sceneEntity(game.world)).toBeUndefined();
  });

  it("finds the scene again after its entity loses its Scene or is destroyed", () => {
    const game = createGame({ data: DATA, objectTypes: [BOX], seed: 1 });
    const { world } = game;
    expect(sceneEntity(world)).toBe(1);
    world.remove(1, Scene);
    const other = world.create();
    world.add(other, Scene, {
      id: "s",
      width: 1,
      height: 1,
      backgroundColor: "#000000",
      layersFollowCamera: [],
    });
    expect(sceneEntity(world)).toBe(other);
    world.destroy(other);
    expect(sceneEntity(world)).toBeUndefined();
    world.add(1, Scene, {
      id: "s",
      width: 1,
      height: 1,
      backgroundColor: "#000000",
      layersFollowCamera: [],
    });
    expect(sceneEntity(world)).toBe(1);
  });
});

describe("checkObjectProperties", () => {
  const images = new Map([["assets/box.png", { filtering: "project", grid: null } as const]]);

  it("checks an object with its type", () => {
    const object = { id: "o", name: "Box", type: "test.box", properties: { size: "x" } };
    expect(checkObjectProperties([BOX], object, images)).toEqual([
      { path: ["size"], message: "Expected a number", code: "invalid-value" },
    ]);
    expect(checkObjectProperties([BOX], { ...object, properties: { size: 1 } }, images)).toEqual(
      [],
    );
  });

  it("skips an object whose type is unknown", () => {
    const object = { id: "o", name: "Label", type: "test.text", properties: {} };
    expect(checkObjectProperties([BOX], object, images)).toEqual([]);
  });
});

describe("behaviors", () => {
  const Steps = defineComponent<{ steps: number; log: string[] }>("test.steps");
  const log: string[] = [];
  /** A test behavior: counts ticks, by a step its properties give. */
  const STEPPER: BehaviorType<{ step: number }> = {
    type: "test.stepper",
    parse(properties) {
      const step = properties["step"] ?? 1;
      return typeof step === "number"
        ? { ok: true, properties: { step } }
        : {
            ok: false,
            issues: [{ path: ["step"], message: "Expected a number", code: "invalid-value" }],
          };
    },
    create(world, entity) {
      log.push(`create stepper ${entity}`);
      world.add(entity, Steps, { steps: 0, log: [] });
    },
    systems: (objects) => [
      {
        name: "test.stepper.step",
        run: (game) => {
          log.push("behavior system");
          for (const entity of game.world.query(Steps, SceneInstance)) {
            const objectId = game.world.get(entity, SceneInstance)?.objectId ?? "";
            const steps = game.world.get(entity, Steps);
            if (steps !== undefined) steps.steps += objects.get(objectId)?.step ?? 0;
          }
        },
      },
    ],
  };
  const MARKER: BehaviorType<null> = {
    type: "test.marker",
    parse: () => ({ ok: true, properties: null }),
    create: (_world, entity) => {
      log.push(`create marker ${entity}`);
    },
  };
  const WITH_BEHAVIORS: GameData = {
    ...DATA,
    objects: [
      {
        ...(DATA.objects[0] as GameData["objects"][number]),
        behaviors: [
          { name: "Marker", type: "test.marker", properties: {} },
          { name: "Stepper", type: "test.stepper", properties: { step: 3 } },
        ],
      },
    ],
  };

  it("creates each behavior in the object's order, and runs behavior systems before events", () => {
    log.length = 0;
    const game = createGame({
      data: WITH_BEHAVIORS,
      objectTypes: [BOX],
      behaviorTypes: [STEPPER, MARKER],
      seed: 1,
      events: () => ({ name: "events", run: () => log.push("events") }),
      systems: [{ name: "game", run: () => log.push("game system") }],
    });
    expect(log).toEqual([
      "create marker 2",
      "create stepper 2",
      "create marker 3",
      "create stepper 3",
    ]);
    log.length = 0;
    game.step();
    expect(log).toEqual(["behavior system", "events", "game system"]);
    expect(game.world.get(2, Steps)?.steps).toBe(3);
  });

  it("refuses a behavior with no type, or with bad properties", () => {
    const broken: GameData = {
      ...DATA,
      objects: [
        {
          ...(DATA.objects[0] as GameData["objects"][number]),
          behaviors: [
            { name: "Stepper", type: "test.stepper", properties: { step: "x" } },
            { name: "Wings", type: "test.wings", properties: {} },
          ],
        },
      ],
    };
    expect(() =>
      createGame({ data: broken, objectTypes: [BOX], behaviorTypes: [STEPPER], seed: 1 }),
    ).toThrow(
      'The project cannot start:\n- The object "Box" (test.box): behaviors.Stepper.properties.step: Expected a number\n- The behavior Wings of "Box" has the type test.wings, which no plugin gives. Known behavior types: test.stepper',
    );
    expect(() => createGame({ data: broken, objectTypes: [BOX], seed: 1 })).toThrow(
      "Known behavior types: none",
    );
    expect(() =>
      createGame({ data: DATA, objectTypes: [BOX], behaviorTypes: [STEPPER, STEPPER], seed: 1 }),
    ).toThrow("Two behavior types are named test.stepper");
  });

  it("are checked with the object, each issue with its behavior's index", () => {
    const images = new Map<string, ImageSettings>();
    const object = {
      id: "o",
      name: "Box",
      type: "test.box",
      properties: { size: "x" },
      behaviors: [
        { name: "Other", type: "test.other", properties: {} },
        { name: "Stepper", type: "test.stepper", properties: { step: false } },
      ],
    };
    expect(checkObjectProperties([BOX], object, images, [STEPPER])).toEqual([
      { path: ["size"], message: "Expected a number", code: "invalid-value" },
      { path: ["step"], message: "Expected a number", code: "invalid-value", behavior: 1 },
    ]);
  });
});
