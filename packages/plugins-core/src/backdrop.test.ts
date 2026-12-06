import { type ImageSettings, Sprite, World } from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import { BackdropObject } from "./backdrop.ts";

const GRID: ImageSettings = {
  filtering: "project",
  grid: {
    cellWidth: 16,
    cellHeight: 16,
    columns: 4,
    rows: 2,
    offsetX: 0,
    offsetY: 0,
    spacingX: 0,
    spacingY: 0,
  },
};

const IMAGES = new Map<string, ImageSettings>([
  ["assets/sky.png", { filtering: "smooth", grid: null }],
  ["assets/tiles.png", GRID],
]);

describe("BackdropObject", () => {
  it("reads a plain image or a cell of a grid", () => {
    expect(BackdropObject.parse({ image: "assets/sky.png" }, { images: IMAGES })).toEqual({
      ok: true,
      properties: { image: "assets/sky.png", cell: null },
    });
    expect(
      BackdropObject.parse({ image: "assets/tiles.png", cell: 7 }, { images: IMAGES }),
    ).toEqual({ ok: true, properties: { image: "assets/tiles.png", cell: 7 } });
  });

  it.each([
    [{}, [], 'Missing key "image"', "invalid-value"],
    [
      { image: "assets/sky.png", size: 2 },
      [],
      'Unknown key "size". Remove it or fix its spelling',
      "invalid-value",
    ],
    [{ image: 3 }, ["image"], "Expected the path of an image", "invalid-value"],
    [
      { image: "assets/gone.png" },
      ["image"],
      "There is no image assets/gone.png in the project. Images go in assets/",
      "broken-reference",
    ],
    [
      { image: "assets/sky.png", cell: 0 },
      ["cell"],
      'assets/sky.png is a plain image, with no cells: remove "cell"',
      "invalid-value",
    ],
    [
      { image: "assets/tiles.png" },
      [],
      'assets/tiles.png is a grid of 8 cells: give "cell", a whole number from 0 to 7',
      "invalid-value",
    ],
    [
      { image: "assets/tiles.png", cell: 8 },
      ["cell"],
      'assets/tiles.png is a grid of 8 cells: give "cell", a whole number from 0 to 7',
      "invalid-value",
    ],
    [
      { image: "assets/tiles.png", cell: 1.5 },
      ["cell"],
      'assets/tiles.png is a grid of 8 cells: give "cell", a whole number from 0 to 7',
      "invalid-value",
    ],
  ])("reports %j", (properties, path, message, code) => {
    expect(BackdropObject.parse(properties, { images: IMAGES })).toEqual({
      ok: false,
      issues: [{ path, message, code }],
    });
  });

  it("gives a new instance its sprite", () => {
    const world = new World();
    const entity = world.create();
    BackdropObject.create(world, entity, { image: "assets/tiles.png", cell: 2 });
    expect(world.get(entity, Sprite)).toEqual({
      image: "assets/tiles.png",
      cell: 2,
      flipX: false,
    });
    expect(BackdropObject.systems).toBeUndefined();
  });
});
