import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import { createEventsCheck } from "@fennec-wge/compiler";
import { hasErrors, loadProject } from "@fennec-wge/format";
import { Animation, CORE_EVENT_PROVIDERS, CORE_OBJECT_TYPES } from "@fennec-wge/plugins-core";
import {
  Camera,
  checkObjectProperties,
  type Entity,
  type EventSystemFactory,
  type Game,
  type GameData,
  gameVariablesEntity,
  type InputEvent,
  Label,
  Position,
  SceneInstance,
  Sprite,
  sceneEntity,
  TICK_SECONDS,
  Variables,
} from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import { compileProjectSheet, readProjectFiles } from "../event-sheets-plugin.ts";
import { createDesertGame } from "./desert-walk.ts";

const PROJECT = fileURLToPath(new URL("../project/", import.meta.url));
const SHEET = "scenes/desert/desert.events";

/** How fast the fennec walks, in pixels per second, as desert.events says. */
const WALK_SPEED = 90;

const OPTIONS = {
  checkProperties: (
    object: Parameters<typeof checkObjectProperties>[1],
    images: Parameters<typeof checkObjectProperties>[2],
  ) => checkObjectProperties(CORE_OBJECT_TYPES, object, images),
  checkEvents: createEventsCheck({
    objectTypes: CORE_OBJECT_TYPES,
    providers: CORE_EVENT_PROVIDERS,
  }),
};

const DATA = ((): GameData => {
  const { project, problems } = loadProject(readProjectFiles(PROJECT), OPTIONS);
  if (project === undefined || hasErrors(problems)) throw new Error("The demo project must load");
  return project;
})();

/** The compiled event sheet, loaded as the demo's bundle loads it. */
const EVENTS = await (async (): Promise<EventSystemFactory> => {
  const javascript = stripTypeScriptTypes(compileProjectSheet(PROJECT, SHEET));
  const module = (await import(
    /* @vite-ignore */ `data:text/javascript,${encodeURIComponent(javascript)}`
  )) as { createEventSystem: EventSystemFactory };
  return module.createEventSystem;
})();

/** The fennec's entity in a demo game. */
function fennecOf(game: Game): Entity {
  const id = DATA.objects.find((object) => object.name === "Fennec")?.id;
  const entity = game.world
    .query(SceneInstance)
    .find((candidate) => game.world.get(candidate, SceneInstance)?.objectId === id);
  if (entity === undefined) throw new Error("The demo needs a fennec");
  return entity;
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

  it("has a scene wider than the screen, and a smooth sun in a pixel project", () => {
    expect(DATA.manifest.settings).toEqual({ width: 320, height: 180, textureFiltering: "pixel" });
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
      "The event sheet cannot be compiled:\nfennec.json:1:1 A line starts with event, function, when, or, for, do, return or #",
    );
  });
});

describe("the desert event sheet", () => {
  it("walks the fennec right, running, with the camera on it, then idles", () => {
    const game = createDesertGame(DATA, EVENTS);
    const fennec = fennecOf(game);
    const start = positionOf(game, fennec);
    expect(game.world.get(fennec, Animation)?.name).toBe("idle");
    game.step([key("down", "ArrowRight")]);
    for (let tick = 1; tick < 60; tick++) game.step();
    const position = positionOf(game, fennec);
    expect(position.x).toBeCloseTo(start.x + WALK_SPEED);
    expect(game.world.get(fennec, Animation)?.name).toBe("run");
    expect(game.world.get(fennec, Sprite)?.flipX).toBe(false);
    expect(game.world.get(1, Camera)).toEqual({ x: position.x + 8, y: position.y + 8 });
    game.step([key("up", "ArrowRight"), key("down", "KeyA")]);
    expect(game.world.get(fennec, Sprite)?.flipX).toBe(true);
    game.step([key("up", "KeyA")]);
    expect(game.world.get(fennec, Animation)?.name).toBe("idle");
  });

  it("keeps the fennec inside the scene; a diagonal adds both directions", () => {
    const game = createDesertGame(DATA, EVENTS);
    const fennec = fennecOf(game);
    const start = positionOf(game, fennec);
    game.step([key("down", "KeyD"), key("down", "KeyS")]);
    // Until the 8-direction behavior (M6), each key adds its own speed.
    expect(positionOf(game, fennec).x).toBeCloseTo(start.x + WALK_SPEED * TICK_SECONDS);
    expect(positionOf(game, fennec).y).toBeCloseTo(start.y + WALK_SPEED * TICK_SECONDS);
    game.step([key("up", "KeyD"), key("up", "KeyS"), key("down", "KeyW")]);
    for (let tick = 0; tick < 600; tick++) game.step();
    expect(positionOf(game, fennec).y).toBe(0);
  });

  it("collects the gem in the fennec's way, adds 10 to the score and shows it", () => {
    const game = createDesertGame(DATA, EVENTS);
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
    const game = createDesertGame(DATA, EVENTS);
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
      const game = createDesertGame(DATA, EVENTS, 5);
      game.step([key("down", "ArrowRight"), key("down", "ArrowUp")]);
      for (let tick = 0; tick < 120; tick++) game.step();
      return game.hash();
    };
    expect(run()).toBe(run());
  });
});
