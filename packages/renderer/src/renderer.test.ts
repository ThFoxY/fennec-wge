import {
  Camera,
  createGame,
  type Game,
  type GameData,
  Label,
  type ObjectType,
  Position,
  SceneInstance,
  Size,
  Sprite,
  sceneEntity,
} from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import {
  type BackendName,
  type Frame,
  type RenderBackend,
  Renderer,
  viewStart,
} from "./renderer.ts";
import type { ScreenFit } from "./screen.ts";

/** A backend that keeps what it is given. */
class FakeBackend implements RenderBackend {
  readonly name: BackendName = "webgl2";
  readonly frames: Frame[] = [];
  readonly fits: ScreenFit[] = [];
  destroyed = false;

  resize(fit: ScreenFit): void {
    this.fits.push(fit);
  }

  draw(frame: Frame): void {
    this.frames.push(frame);
  }

  destroy(): void {
    this.destroyed = true;
  }
}

/** A test type: an image, with an optional cell. */
const PICTURE: ObjectType<{ image: string; cell: number | null }> = {
  type: "test.picture",
  parse: (properties) => ({
    ok: true,
    properties: {
      image: String(properties["image"]),
      cell: typeof properties["cell"] === "number" ? properties["cell"] : null,
    },
  }),
  create(world, entity, properties) {
    world.add(entity, Sprite, { image: properties.image, cell: properties.cell, flipX: false });
  },
};

function data(filtering: "pixel" | "smooth", sceneWidth = 640): GameData {
  return {
    manifest: {
      name: "Test",
      startSceneId: "scene0000001",
      settings: { width: 320, height: 180, textureFiltering: filtering },
    },
    objects: [
      { id: "hero00000001", name: "Hero", type: "test.picture", properties: { image: "hero.png" } },
      {
        id: "tile00000001",
        name: "Tile",
        type: "test.picture",
        properties: { image: "tiles.png", cell: 3 },
      },
    ],
    scenes: [
      {
        definition: {
          id: "scene0000001",
          name: "Main",
          width: sceneWidth,
          height: 180,
          backgroundColor: "#336699",
          layers: [
            { id: "layer0000001", name: "Back" },
            { id: "layer0000002", name: "Front" },
          ],
        },
        instances: [
          { id: "instance0001", objectId: "hero00000001", layerId: "layer0000002", x: 10, y: 20 },
          { id: "instance0002", objectId: "tile00000001", layerId: "layer0000001", x: 0, y: 100 },
        ],
      },
    ],
    images: [],
  };
}

/** A game whose hero moves 10.4 pixels right each tick, with the camera on it. */
function movingGame(gameData: GameData): Game {
  return createGame({
    data: gameData,
    objectTypes: [PICTURE],
    seed: 1,
    systems: [
      {
        name: "move",
        run: (game) => {
          const position = game.world.get(2, Position);
          const scene = sceneEntity(game.world);
          const camera = scene === undefined ? undefined : game.world.get(scene, Camera);
          if (position === undefined || camera === undefined) return;
          position.x += 10.4;
          camera.x = position.x;
        },
      },
    ],
  });
}

describe("Renderer", () => {
  it("draws the scene's background, then sprites by layer, then by creation order", () => {
    const backend = new FakeBackend();
    const game = movingGame(data("smooth"));
    const renderer = new Renderer({ game, data: data("smooth"), backend });
    const frame = renderer.draw(1);
    expect(frame).toBe(backend.frames[0]);
    expect(frame).toEqual({
      background: "#336699",
      items: [
        { kind: "sprite", entity: 3, image: "tiles.png", cell: 3, flipX: false, x: 0, y: 100 },
        { kind: "sprite", entity: 2, image: "hero.png", cell: null, flipX: false, x: 10, y: 20 },
      ],
    });
    expect(renderer.backendName).toBe("webgl2");
  });

  it("gives a sprite the size its instance has, as captured", () => {
    const game = movingGame(data("smooth"));
    const size = { width: 64, height: 8, repeat: true };
    game.world.add(3, Size, size);
    const renderer = new Renderer({ game, data: data("smooth"), backend: new FakeBackend() });
    size.width = 1;
    const [tile, hero] = renderer.draw(1).items;
    expect(tile).toMatchObject({ entity: 3, size: { width: 64, height: 8, repeat: true } });
    expect(hero).not.toHaveProperty("size");
  });

  it("draws between the previous tick and the last one", () => {
    const game = movingGame(data("smooth", 320));
    const renderer = new Renderer({ game, data: data("smooth", 320), backend: new FakeBackend() });
    game.step();
    renderer.capture();
    const hero = (frame: Frame) => frame.items.find((sprite) => sprite.entity === 2)?.x;
    expect(hero(renderer.draw(0))).toBeCloseTo(10);
    expect(hero(renderer.draw(0.5))).toBeCloseTo(15.2);
    expect(hero(renderer.draw(1))).toBeCloseTo(20.4);
    expect(hero(renderer.draw(7))).toBeCloseTo(20.4);
    expect(hero(renderer.draw(-1))).toBeCloseTo(10);
  });

  it("puts pixel games on whole pixels", () => {
    const game = movingGame(data("pixel", 320));
    const renderer = new Renderer({ game, data: data("pixel", 320), backend: new FakeBackend() });
    game.step();
    renderer.capture();
    const xs = [0, 0.25, 0.5, 1].map(
      (alpha) => renderer.draw(alpha).items.find((sprite) => sprite.entity === 2)?.x,
    );
    expect(xs).toEqual([10, 13, 15, 20]);
  });

  it("follows the camera, kept inside the scene", () => {
    const game = movingGame(data("pixel"));
    const renderer = new Renderer({ game, data: data("pixel"), backend: new FakeBackend() });
    const tile = (frame: Frame) => frame.items.find((sprite) => sprite.entity === 3)?.x;
    for (let tick = 0; tick < 30; tick++) {
      game.step();
      renderer.capture();
    }
    // The hero is at 322: the screen starts at 322 − 160 = 162.
    expect(tile(renderer.draw(1))).toBe(-162);
    for (let tick = 0; tick < 100; tick++) {
      game.step();
      renderer.capture();
    }
    // The screen stops at the scene's right edge: 640 − 320.
    expect(tile(renderer.draw(1))).toBe(-320);
  });

  it("draws an entity created since the previous tick where it is", () => {
    const game = movingGame(data("smooth", 320));
    const renderer = new Renderer({ game, data: data("smooth", 320), backend: new FakeBackend() });
    const entity = game.world.create();
    game.world.add(entity, Position, { x: 50, y: 60 });
    game.world.add(entity, Sprite, { image: "hero.png", cell: null, flipX: true });
    game.step();
    renderer.capture();
    expect(renderer.draw(0.5).items.find((sprite) => sprite.entity === entity)).toEqual({
      kind: "sprite",
      entity,
      image: "hero.png",
      cell: null,
      flipX: true,
      x: 50,
      y: 60,
    });
  });

  it("forgets destroyed entities and draws a world with no scene on black", () => {
    const game = movingGame(data("smooth"));
    const renderer = new Renderer({ game, data: data("smooth"), backend: new FakeBackend() });
    game.world.destroy(1);
    game.world.destroy(2);
    renderer.capture();
    const frame = renderer.draw(1);
    expect(frame.background).toBe("#000000");
    expect(frame.items.map((sprite) => sprite.entity)).toEqual([3]);
  });

  it("draws the captured state only, and drops a sprite removed at the next capture", () => {
    const game = movingGame(data("smooth"));
    const renderer = new Renderer({ game, data: data("smooth"), backend: new FakeBackend() });
    const before = renderer.draw(1);
    game.world.remove(2, Sprite);
    game.world.add(3, Sprite, { image: "other.png", cell: 1, flipX: true });
    expect(renderer.draw(1)).toEqual(before);
    renderer.capture();
    expect(renderer.draw(1).items).toEqual([
      expect.objectContaining({ entity: 3, image: "other.png", cell: 1, flipX: true }),
    ]);
  });

  it("draws labels with sprites, by layer, and keeps fixed layers on the screen", () => {
    const fixed = data("pixel");
    const scene = fixed.scenes[0] as GameData["scenes"][number];
    const layers = scene.definition.layers.map((layer, index) =>
      index === 1 ? { ...layer, followsCamera: false } : layer,
    );
    const gameData = {
      ...fixed,
      scenes: [{ ...scene, definition: { ...scene.definition, layers } }],
    };
    const game = movingGame(gameData);
    const score = game.world.create();
    game.world.add(score, Position, { x: 4, y: 2 });
    game.world.add(score, SceneInstance, { id: "s", objectId: "score", layer: 0 });
    game.world.add(score, Label, { text: "Score: 0", size: 8, color: "#ffffff" });
    const renderer = new Renderer({ game, data: gameData, backend: new FakeBackend() });
    for (let tick = 0; tick < 30; tick++) {
      game.step();
      renderer.capture();
    }
    game.world.add(score, Label, { text: "Score: 10", size: 8, color: "#ffffff" });
    renderer.capture();
    const { items } = renderer.draw(1);
    expect(items.map((item) => item.entity)).toEqual([3, score, 2]);
    // The hero is at 322, so the screen starts at 162: the label scrolls with its layer,
    // while the hero's layer is fixed to the screen.
    expect(items[1]).toEqual({
      kind: "label",
      entity: score,
      text: "Score: 10",
      size: 8,
      color: "#ffffff",
      x: 4 - 162,
      y: 2,
    });
    expect(items[2]).toMatchObject({ kind: "sprite", x: 322, y: 20 });
  });

  it("refuses a layer that is not an index", () => {
    const game = movingGame(data("smooth"));
    const renderer = new Renderer({ game, data: data("smooth"), backend: new FakeBackend() });
    game.world.add(2, SceneInstance, { id: "x", objectId: "y", layer: -1 });
    expect(() => renderer.capture()).toThrow("Entity 2 is on layer -1");
  });

  it("fits the screen and tells the backend", () => {
    const backend = new FakeBackend();
    const renderer = new Renderer({
      game: movingGame(data("pixel")),
      data: data("pixel"),
      backend,
    });
    const fit = renderer.resize(1000, 600, 1);
    expect(fit).toEqual({
      left: 20,
      top: 30,
      width: 960,
      height: 540,
      scale: 3,
      devicePixelRatio: 1,
    });
    expect(backend.fits).toEqual([fit]);
  });

  it("frees the backend", () => {
    const backend = new FakeBackend();
    new Renderer({ game: movingGame(data("pixel")), data: data("pixel"), backend }).destroy();
    expect(backend.destroyed).toBe(true);
  });
});

describe("viewStart", () => {
  it("centers the screen on the camera, inside the scene", () => {
    expect(viewStart(500, 320, 1000)).toBe(340);
    expect(viewStart(10, 320, 1000)).toBe(0);
    expect(viewStart(990, 320, 1000)).toBe(680);
  });

  it("centers a scene smaller than the screen", () => {
    expect(viewStart(0, 320, 200)).toBe(-60);
  });
});
