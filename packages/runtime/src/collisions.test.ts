import { describe, expect, it } from "vitest";
import {
  overlappingPairs,
  overlaps,
  rectangleOf,
  SpatialGrid,
  setCollisionImages,
} from "./collisions.ts";
import type { GameImage } from "./game-data.ts";
import { Position, Size, Sprite } from "./scene-components.ts";
import { type Entity, World } from "./world.ts";

const IMAGES: GameImage[] = [
  { path: "plain.png", settings: { filtering: "project", grid: null }, width: 10, height: 20 },
  { path: "unknown.png", settings: { filtering: "project", grid: null } },
  {
    path: "sheet.png",
    settings: {
      filtering: "project",
      grid: {
        cellWidth: 16,
        cellHeight: 8,
        columns: 4,
        rows: 1,
        offsetX: 0,
        offsetY: 0,
        spacingX: 0,
        spacingY: 0,
      },
    },
  },
];

function worldWith(...boxes: [x: number, y: number, image?: string][]): World {
  const world = new World();
  setCollisionImages(world, IMAGES);
  for (const [x, y, image = "plain.png"] of boxes) {
    const entity = world.create();
    world.add(entity, Position, { x, y });
    world.add(entity, Sprite, { image, cell: image === "sheet.png" ? 2 : null, flipX: false });
  }
  return world;
}

describe("rectangleOf", () => {
  it("gives the plain image's size, or the grid's cell size, at the position", () => {
    const world = worldWith([1, 2], [3, 4, "sheet.png"]);
    expect(rectangleOf(world, 1)).toEqual({ x: 1, y: 2, width: 10, height: 20 });
    expect(rectangleOf(world, 2)).toEqual({ x: 3, y: 4, width: 16, height: 8 });
  });

  it("gives the instance's own size, whatever the picture's", () => {
    const world = worldWith([1, 2, "unknown.png"]);
    world.add(1, Size, { width: 300, height: 5, repeat: true });
    expect(rectangleOf(world, 1)).toEqual({ x: 1, y: 2, width: 300, height: 5 });
  });

  it("gives none without a sprite, and stops on a plain image of unknown size", () => {
    const world = worldWith([0, 0, "unknown.png"]);
    const text = world.create();
    world.add(text, Position, { x: 0, y: 0 });
    expect(rectangleOf(world, text)).toBeUndefined();
    expect(() => rectangleOf(world, 1)).toThrow(
      "The size of the image unknown.png is unknown, so it cannot collide",
    );
  });
});

describe("overlaps", () => {
  const box = { x: 0, y: 0, width: 10, height: 10 };
  it.each([
    [{ x: 9.5, y: 9.5, width: 1, height: 1 }, true],
    [{ x: 2, y: 2, width: 1, height: 1 }, true],
    [{ x: 10, y: 0, width: 5, height: 5 }, false],
    [{ x: 0, y: -5, width: 5, height: 5 }, false],
    [{ x: -20, y: 0, width: 5, height: 5 }, false],
  ])("%j overlaps a 10-pixel box at the origin: %s", (other, expected) => {
    expect(overlaps(box, other)).toBe(expected);
    expect(overlaps(other, box)).toBe(expected);
  });
});

describe("SpatialGrid", () => {
  it("finds the rectangles a rectangle overlaps, across cells, in creation order", () => {
    const world = worldWith([100, 0], [0, 0], [-70, -70], [60, 60], [1000, 1000]);
    const grid = new SpatialGrid(world, [5, 4, 3, 2, 1]);
    expect(grid.search({ x: -100, y: -100, width: 200, height: 110 })).toEqual([2, 3]);
    expect(grid.search({ x: 55, y: -5, width: 50, height: 100 })).toEqual([1, 4]);
    expect(grid.search({ x: 500, y: 500, width: 10, height: 10 })).toEqual([]);
    expect(grid.rectangle(4)).toEqual({ x: 60, y: 60, width: 10, height: 20 });
  });

  it("puts no instance at an infinite, NaN or enormous position in a cell", () => {
    const world = worldWith([Number.POSITIVE_INFINITY, 0], [1e20, 0], [Number.NaN, 0], [0, 0]);
    const grid = new SpatialGrid(world, [1, 2, 3, 4]);
    expect(grid.search({ x: 0, y: 0, width: 5, height: 5 })).toEqual([4]);
    expect(grid.search({ x: 1e20, y: 0, width: 5, height: 5 })).toEqual([]);
    expect(overlappingPairs(world, [1, 2, 3], [4])).toEqual([]);
  });

  it("finds the largest instances, and searches the largest areas, without visiting every cell", () => {
    const world = worldWith([-500_000, -500_000], [5, 5], [2_000_000, 0], [Number.NaN, 0]);
    world.add(1, Size, { width: 1_000_000, height: 1_000_000, repeat: true });
    const grid = new SpatialGrid(world, [4, 3, 2, 1]);
    expect(grid.search({ x: 0, y: 0, width: 10, height: 10 })).toEqual([1, 2]);
    expect(grid.search({ x: 600_000, y: 0, width: 10, height: 10 })).toEqual([]);
    expect(grid.search({ x: 0, y: 0, width: 5_000_000, height: 5_000_000 })).toEqual([1, 2, 3]);
  });

  it("leaves out entities without a rectangle", () => {
    const world = worldWith([0, 0]);
    const text = world.create();
    expect(new SpatialGrid(world, [1, text]).search({ x: 0, y: 0, width: 5, height: 5 })).toEqual([
      1,
    ]);
  });
});

describe("overlappingPairs", () => {
  it("pairs each owner with the others it overlaps, never with itself", () => {
    const world = worldWith([0, 0], [5, 5], [50, 50], [200, 200]);
    const all: Entity[] = [1, 2, 3, 4];
    expect(overlappingPairs(world, [1, 2], all)).toEqual([
      [1, 2],
      [2, 1],
    ]);
    expect(overlappingPairs(world, [4], all)).toEqual([]);
  });

  it("finds the pairs in a long row, each with its neighbors only", () => {
    const boxes: [number, number][] = Array.from({ length: 3000 }, (_, index) => [index * 8, 0]);
    const world = worldWith(...boxes);
    const entities = world.query(Position);
    const pairs = overlappingPairs(world, entities, entities);
    // A 10-pixel box every 8 pixels overlaps the one before and the one after.
    expect(pairs).toHaveLength(2 * 2999);
    expect(pairs.slice(0, 3)).toEqual([
      [1, 2],
      [2, 1],
      [2, 3],
    ]);
  });
});
