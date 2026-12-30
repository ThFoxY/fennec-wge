import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import { createEventsCheck } from "@fennec-wge/compiler";
import { hasErrors, loadProject, type Project } from "@fennec-wge/format";
import {
  Animation,
  CORE_BEHAVIOR_TYPES,
  CORE_EVENT_PROVIDERS,
  CORE_OBJECT_TYPES,
  EightDirectionState,
  PlatformState,
} from "@fennec-wge/plugins-core";
import {
  Camera,
  type Entity,
  type EventSystemFactory,
  type Game,
  gameVariablesEntity,
  type InputEvent,
  Label,
  Position,
  runReplay,
  SceneInstance,
  Sprite,
  sceneEntity,
  Variables,
} from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import {
  checkProperties,
  compileProjectSheet,
  readImageHeaders,
  readProjectFiles,
} from "../event-sheets-plugin.ts";
import { createDemoGame } from "./demo-game.ts";

const PROJECT = fileURLToPath(new URL("../project/", import.meta.url));

/** How fast the fennec walks, in pixels per second, as its behavior says. */
const WALK_SPEED = 90;

const OPTIONS = {
  checkProperties,
  checkEvents: createEventsCheck({
    objectTypes: CORE_OBJECT_TYPES,
    behaviorTypes: CORE_BEHAVIOR_TYPES,
    providers: CORE_EVENT_PROVIDERS,
  }),
  imageHeaders: readImageHeaders(PROJECT),
};

const DATA = ((): Project => {
  const { project, problems } = loadProject(readProjectFiles(PROJECT), OPTIONS);
  if (project === undefined || hasErrors(problems)) throw new Error("The demo project must load");
  return project;
})();

/** A compiled event sheet, loaded as the demo's bundle loads it. */
async function compiled(sheet: string): Promise<EventSystemFactory> {
  const javascript = stripTypeScriptTypes(compileProjectSheet(PROJECT, sheet));
  const module = (await import(
    /* @vite-ignore */ `data:text/javascript,${encodeURIComponent(javascript)}`
  )) as { createEventSystem: EventSystemFactory };
  return module.createEventSystem;
}

const EVENTS = await compiled("scenes/desert/desert.events");
const CLIFFS_EVENTS = await compiled("scenes/cliffs/cliffs.events");
const CLIFFS_ID = DATA.scenes.find((scene) => scene.definition.name === "Cliffs")?.definition
  .id as string;

/** The only instance of an object in a demo game. */
function fennecOf(game: Game, name = "Fennec"): Entity {
  const id = DATA.objects.find((object) => object.name === name)?.id;
  const entity = game.world
    .query(SceneInstance)
    .find((candidate) => game.world.get(candidate, SceneInstance)?.objectId === id);
  if (entity === undefined) throw new Error(`The scene needs a ${name}`);
  return entity;
}

function steps(game: Game, count: number, events: InputEvent[] = []): void {
  game.step(events);
  for (let tick = 1; tick < count; tick++) game.step();
}

function positionOf(game: Game, entity: Entity): { x: number; y: number } {
  const position = game.world.get(entity, Position);
  if (position === undefined) throw new Error("The fennec needs a position");
  return { x: position.x, y: position.y };
}

const key = (type: "down" | "up", code: string): InputEvent => ({
  device: "keyboard",
  type,
  code,
  key: code,
});

describe("the demo project", () => {
  it("is valid, canonical, and passes the plugins' and the event sheet's checks", () => {
    expect(loadProject(readProjectFiles(PROJECT), OPTIONS).problems).toEqual([]);
  });

  it("has scenes wider than the screen, and a smooth sun in a pixel project", () => {
    expect(DATA.manifest.settings).toEqual({ width: 320, height: 180, textureFiltering: "pixel" });
    expect(DATA.scenes.map((scene) => scene.definition.name).sort()).toEqual(["Cliffs", "Desert"]);
    expect(DATA.scenes[0]?.definition.width).toBeGreaterThan(DATA.manifest.settings.width);
    expect(DATA.images.find((image) => image.path === "assets/scenery/sun.png")?.settings).toEqual({
      filtering: "smooth",
      grid: null,
    });
  });

  it("reports a mistake in the event sheet at its line", () => {
    expect(() => compileProjectSheet(PROJECT, "scenes/desert/missing.events")).toThrow(
      "has no file scenes/desert/missing.events",
    );
    expect(() => compileProjectSheet(PROJECT, "fennec.json")).toThrow(
      "The event sheet cannot be compiled:\nfennec.json:1:1 A line starts with event, section, function, when, or, xor, for, do, return or #",
    );
  });
});

describe("the desert event sheet", () => {
  it("walks the fennec right with its behavior, running, with the camera on it, then idles", () => {
    const game = createDemoGame(DATA, EVENTS);
    const fennec = fennecOf(game);
    const start = positionOf(game, fennec);
    expect(game.world.get(fennec, Animation)?.name).toBe("idle");
    steps(game, 60, [key("down", "ArrowRight")]);
    const position = positionOf(game, fennec);
    // A tenth of a second to reach its speed, then a steady walk.
    expect(position.x).toBeGreaterThan(start.x + WALK_SPEED - 5);
    expect(position.x).toBeLessThan(start.x + WALK_SPEED);
    expect(game.world.get(fennec, Animation)?.name).toBe("run");
    expect(game.world.get(fennec, Sprite)?.flipX).toBe(false);
    expect(game.world.get(1, Camera)).toEqual({ x: position.x + 8, y: position.y + 8 });
    steps(game, 10, [key("up", "ArrowRight"), key("down", "KeyA")]);
    expect(game.world.get(fennec, Sprite)?.flipX).toBe(true);
    steps(game, 10, [key("up", "KeyA")]);
    expect(game.world.get(fennec, Animation)?.name).toBe("idle");
  });

  it("keeps the fennec inside the scene, as fast on a diagonal as straight", () => {
    const game = createDemoGame(DATA, EVENTS);
    const fennec = fennecOf(game);
    steps(game, 30, [key("down", "KeyD"), key("down", "KeyS")]);
    const speed = game.world.get(fennec, EightDirectionState);
    expect(Math.hypot(speed?.speedX ?? 0, speed?.speedY ?? 0)).toBeCloseTo(WALK_SPEED);
    steps(game, 600, [key("up", "KeyD"), key("up", "KeyS"), key("down", "KeyW")]);
    expect(positionOf(game, fennec).y).toBe(0);
  });

  it("collects the gem in the fennec's way, adds 10 to the score and shows it", () => {
    const game = createDemoGame(DATA, EVENTS);
    const gemId = DATA.objects.find((object) => object.name === "Gem")?.id;
    const gems = (): number =>
      game.world
        .query(SceneInstance)
        .filter((entity) => game.world.get(entity, SceneInstance)?.objectId === gemId).length;
    const score = game.world.query(Label)[0] as Entity;
    expect(gems()).toBe(5);
    expect(game.world.get(score, Label)?.text).toBe("Score: 0");
    game.step([key("down", "ArrowRight")]);
    for (let tick = 1; tick < 60; tick++) game.step();
    expect(gems()).toBe(4);
    expect(game.world.get(gameVariablesEntity(game.world) as Entity, Variables)).toEqual({
      score: 10,
    });
    expect(game.world.get(score, Label)?.text).toBe("Score: 10");
  });

  it("numbers the gems 1 to 5 in creation order when the scene starts", () => {
    const game = createDemoGame(DATA, EVENTS);
    const gemId = DATA.objects.find((object) => object.name === "Gem")?.id;
    game.step();
    const ranks = game.world
      .query(SceneInstance)
      .filter((entity) => game.world.get(entity, SceneInstance)?.objectId === gemId)
      .map((entity) => game.world.get(entity, Variables)?.["rank"]);
    expect(ranks).toEqual([1, 2, 3, 4, 5]);
    expect(game.world.get(sceneEntity(game.world) as Entity, Variables)).toEqual({ gems: 5 });
  });

  it("gives the same state hash for the same inputs", () => {
    const run = (): string => {
      const game = createDemoGame(DATA, EVENTS, { seed: 5 });
      game.step([key("down", "ArrowRight"), key("down", "ArrowUp")]);
      for (let tick = 0; tick < 120; tick++) game.step();
      return game.hash();
    };
    expect(run()).toBe(run());
  });
});

describe("the cliffs scene", () => {
  const start = (): { game: Game; climber: Entity } => {
    const game = createDemoGame(DATA, CLIFFS_EVENTS, { sceneId: CLIFFS_ID });
    return { game, climber: fennecOf(game, "Climber") };
  };

  it("stands the climber on the floor, and stops it at the wall", () => {
    const { game, climber } = start();
    game.step();
    expect(game.world.get(climber, PlatformState)?.onFloor).toBe(true);
    expect(game.world.get(climber, Animation)?.name).toBe("idle");
    steps(game, 120, [key("down", "ArrowRight")]);
    // The wall's left side is at x 160; the climber is 16 pixels wide.
    expect(positionOf(game, climber)).toEqual({ x: 144, y: 238 });
    expect(game.world.get(climber, Animation)?.name).toBe("idle");
  });

  it("jumps over the wall, shows its jump and fall, and lands on the far side", () => {
    const { game, climber } = start();
    steps(game, 120, [key("down", "ArrowRight")]);
    game.step([key("down", "Space")]);
    steps(game, 8);
    expect(game.world.get(climber, Animation)?.name).toBe("jump");
    steps(game, 20);
    expect(game.world.get(climber, Animation)?.name).toBe("fall");
    steps(game, 60);
    expect(positionOf(game, climber).x).toBeGreaterThan(176);
    expect(positionOf(game, climber).y).toBe(238);
    expect(game.world.get(climber, Animation)?.name).toBe("run");
    expect(game.world.get(1, Camera)?.x).toBe(positionOf(game, climber).x + 8);
  });

  it("lands on a ledge", () => {
    const { game, climber } = start();
    const position = game.world.get(climber, Position);
    if (position === undefined) throw new Error("The climber needs a position");
    position.x = 260;
    position.y = 150;
    steps(game, 60);
    // The first steps' top is at y 210.
    expect(positionOf(game, climber)).toEqual({ x: 260, y: 194 });
    expect(game.world.get(climber, PlatformState)?.onFloor).toBe(true);
  });
});

describe("the golden replays", () => {
  const replay = (name: string) => {
    const found = DATA.replays?.find((candidate) => candidate.name === name);
    if (found === undefined) throw new Error(`The demo needs the replay ${name}`);
    return found;
  };

  it("collect the gem, and reach their recorded hashes", () => {
    const game = createDemoGame(DATA, EVENTS, { sceneId: replay("collect-gem").sceneId });
    expect(runReplay(game, replay("collect-gem")).divergedAt).toBeUndefined();
    expect(game.world.get(gameVariablesEntity(game.world) as Entity, Variables)).toEqual({
      score: 10,
    });
  });

  it("jump the wall in the cliffs", () => {
    const game = createDemoGame(DATA, CLIFFS_EVENTS, { sceneId: CLIFFS_ID });
    expect(runReplay(game, replay("jump-wall")).divergedAt).toBeUndefined();
    expect(positionOf(game, fennecOf(game, "Climber")).x).toBeGreaterThan(176);
  });
});
