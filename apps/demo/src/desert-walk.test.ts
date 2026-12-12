import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { hasErrors, loadProject } from "@fennec-wge/format";
import { Animation, CORE_OBJECT_TYPES } from "@fennec-wge/plugins-core";
import {
  Camera,
  checkObjectProperties,
  type Entity,
  type Game,
  type GameData,
  type InputEvent,
  Position,
  runHeadless,
  SceneInstance,
  Sprite,
} from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import { createDesertGame, WALK_SPEED, walkSystem } from "./desert-walk.ts";

const PROJECT = fileURLToPath(new URL("../project/", import.meta.url));

/** Reads the demo project as `fennec` does: images listed, never read. */
function readProject(): Map<string, string> {
  const paths = readdirSync(PROJECT, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(PROJECT, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .sort();
  return new Map(
    paths.map((path) => [
      path,
      path.endsWith(".png") ? "" : readFileSync(join(PROJECT, path), "utf8"),
    ]),
  );
}

const DATA = ((): GameData => {
  const { project, problems } = loadProject(readProject(), {
    checkProperties: (object, images) => checkObjectProperties(CORE_OBJECT_TYPES, object, images),
  });
  if (project === undefined || hasErrors(problems)) throw new Error("The demo project must load");
  return project;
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
  it("is valid, canonical, and passes the plugins' checks", () => {
    const { problems } = loadProject(readProject(), {
      checkProperties: (object, images) => checkObjectProperties(CORE_OBJECT_TYPES, object, images),
    });
    expect(problems).toEqual([]);
  });

  it("has a scene wider than the screen, and a smooth sun in a pixel project", () => {
    expect(DATA.manifest.settings).toEqual({ width: 320, height: 180, textureFiltering: "pixel" });
    expect(DATA.scenes[0]?.definition.width).toBeGreaterThan(DATA.manifest.settings.width);
    expect(DATA.images.find((image) => image.path === "assets/scenery/sun.png")?.settings).toEqual({
      filtering: "smooth",
      grid: null,
    });
  });
});

describe("createDesertGame", () => {
  it("walks the fennec right, running, with the camera on it, then idles", () => {
    const game = createDesertGame(DATA);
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

  it("keeps the fennec inside the scene, at the same speed in every direction", () => {
    const game = createDesertGame(DATA);
    const fennec = fennecOf(game);
    const start = positionOf(game, fennec);
    game.step([key("down", "KeyD"), key("down", "KeyS")]);
    const moved = positionOf(game, fennec);
    expect(Math.hypot(moved.x - start.x, moved.y - start.y)).toBeCloseTo(WALK_SPEED / 60);
    game.step([key("up", "KeyD"), key("up", "KeyS"), key("down", "KeyW")]);
    for (let tick = 0; tick < 600; tick++) game.step();
    expect(positionOf(game, fennec).y).toBe(0);
  });

  it("gives the same state hash for the same inputs", () => {
    const run = (): string => {
      const game = createDesertGame(DATA, 5);
      game.step([key("down", "ArrowRight"), key("down", "ArrowUp")]);
      for (let tick = 0; tick < 120; tick++) game.step();
      return game.hash();
    };
    expect(run()).toBe(run());
  });

  it("needs an object named Fennec", () => {
    const objects = DATA.objects.map((object) =>
      object.name === "Fennec" ? { ...object, name: "Fox" } : object,
    );
    expect(() => createDesertGame({ ...DATA, objects })).toThrow(
      'The demo project needs an object named "Fennec"',
    );
  });

  it("walks nothing in a world with no scene", () => {
    const { game } = runHeadless({ seed: 1, systems: [walkSystem("none")], ticks: 3 });
    expect(game.tick).toBe(3);
  });
});
