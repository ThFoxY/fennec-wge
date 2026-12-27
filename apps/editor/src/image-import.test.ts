import type { ImageGrid } from "@fennec-wge/format";
import { describe, expect, it } from "vitest";
import {
  cellAt,
  changeGrid,
  fitGrid,
  gridError,
  imagePathError,
  suggestImagePath,
} from "./image-import.ts";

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

  it("follows the cells, but keeps a count the user chose", () => {
    const size = { width: 96, height: 32 };
    const fitted = fitGrid(GRID, size);
    expect(changeGrid(fitted, "cellWidth", 32, size)).toMatchObject({ columns: 3, rows: 2 });
    const chosen = changeGrid(fitted, "columns", 4, size);
    expect(changeGrid(chosen, "offsetY", 16, size)).toMatchObject({ columns: 4, rows: 1 });
    // A field emptied while typing does not break the link between cells and counts.
    const emptied = changeGrid(fitted, "cellWidth", Number.NaN, size);
    expect(changeGrid(emptied, "cellWidth", 48, size)).toMatchObject({ columns: 2 });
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

describe("cellAt", () => {
  const grid = {
    cellWidth: 16,
    cellHeight: 8,
    columns: 3,
    rows: 2,
    offsetX: 2,
    offsetY: 1,
    spacingX: 4,
    spacingY: 1,
  };

  it.each([
    [2, 1, 0],
    [17.9, 8.9, 0],
    [22, 1, 1],
    [42, 10, 5],
    [18, 1, undefined],
    [2, 9, undefined],
    [1, 1, undefined],
    [62, 1, undefined],
    [2, 19, undefined],
  ])("finds at %s, %s the cell %s", (x, y, cell) => expect(cellAt(grid, x, y)).toBe(cell));
});
