import type { ImageGrid } from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import { cellRegion, gridSize, resolveFiltering } from "./images.ts";

const GRID: ImageGrid = {
  cellWidth: 16,
  cellHeight: 24,
  columns: 3,
  rows: 2,
  offsetX: 2,
  offsetY: 4,
  spacingX: 1,
  spacingY: 3,
};

describe("resolveFiltering", () => {
  it("follows the project unless the image has its own", () => {
    expect(resolveFiltering("project", "pixel")).toBe("pixel");
    expect(resolveFiltering("project", "smooth")).toBe("smooth");
    expect(resolveFiltering("smooth", "pixel")).toBe("smooth");
    expect(resolveFiltering("pixel", "smooth")).toBe("pixel");
  });
});

describe("cellRegion", () => {
  it("numbers cells left to right, then top to bottom, with offset and spacing", () => {
    expect(cellRegion(GRID, 0)).toEqual({ x: 2, y: 4, width: 16, height: 24 });
    expect(cellRegion(GRID, 2)).toEqual({ x: 36, y: 4, width: 16, height: 24 });
    expect(cellRegion(GRID, 4)).toEqual({ x: 19, y: 31, width: 16, height: 24 });
  });

  it("refuses a cell outside the grid", () => {
    for (const cell of [-1, 6, 1.5, Number.NaN]) {
      expect(() => cellRegion(GRID, cell)).toThrow(RangeError);
    }
    expect(() => cellRegion(GRID, 6)).toThrow("The grid has cells 0 to 5, so there is no cell 6");
  });
});

describe("gridSize", () => {
  it("is where the last cell ends", () => {
    expect(gridSize(GRID)).toEqual({ width: 2 + 3 * 16 + 2, height: 4 + 2 * 24 + 3 });
    const last = cellRegion(GRID, 5);
    expect(last.x + last.width).toBe(gridSize(GRID).width);
    expect(last.y + last.height).toBe(gridSize(GRID).height);
  });
});
