import type { ImageGrid } from "@fennec-wge/format";
import { describe, expect, it } from "vitest";
import { fitGrid, gridError, imagePathError, suggestImagePath } from "./image-import.ts";

const GRID: ImageGrid = {
  cellWidth: 16,
  cellHeight: 16,
  columns: 1,
  rows: 1,
  offsetX: 0,
  offsetY: 0,
  spacingX: 0,
  spacingY: 0,
};

describe("suggestImagePath", () => {
  it.each([
    ["My Hero.PNG", "assets/my-hero.png"],
    ["Épée.webp", "assets/epee.webp"],
    ["火.png", "assets/image.png"],
  ])("turns %s into %s", (name, path) => {
    expect(suggestImagePath(name)).toBe(path);
    expect(imagePathError(path, [])).toBeUndefined();
  });
});

describe("imagePathError", () => {
  it.each(["assets/hero.png", "assets/My Sprites/hero_1.PNG", "assets/a-b/c.d.webp"])(
    "accepts %s",
    (path) => expect(imagePathError(path, ["assets/other.png"])).toBeUndefined(),
  );

  it.each([
    "",
    "hero.png",
    "assets/hero.gif",
    "assets/../hero.png",
    "assets//hero.png",
    "assets/a\\b.png",
    "assets/end /hero.png",
    "assets/con/hero.png",
    "assets/nul.png",
    "assets/a:b.png",
    `assets/${"a/".repeat(16)}hero.png`,
  ])("refuses %j", (path) => expect(imagePathError(path, [])).toBeDefined());

  it("refuses a path taken, whatever its case", () => {
    expect(imagePathError("assets/Hero.png", ["assets/hero.png"])).toBe(
      "The project already has assets/hero.png",
    );
  });
});

describe("fitGrid and gridError", () => {
  it("counts the cells that fit, with margins and gaps", () => {
    const size = { width: 70, height: 33 };
    const grid = fitGrid({ ...GRID, offsetX: 2, spacingX: 1 }, size);
    expect(grid).toMatchObject({ columns: 4, rows: 2 });
    expect(gridError(grid, { width: 69, height: 32 })).toBeUndefined();
    expect(gridError(grid, { width: 68, height: 32 })).toMatch(/needs 69 × 32/);
  });

  it("keeps one cell, reported as too large, when none fits", () => {
    const size = { width: 8, height: 8 };
    const grid = fitGrid(GRID, size);
    expect(grid).toMatchObject({ columns: 1, rows: 1 });
    expect(gridError(grid, size)).toMatch(/needs 16 × 16/);
  });

  it.each([Number.NaN, 0, 1.5, -1, 16_385])("refuses a cell width of %d", (cellWidth) => {
    const size = { width: 64, height: 64 };
    expect(gridError(fitGrid({ ...GRID, cellWidth }, size), size)).toMatch(/whole numbers/);
  });
});
