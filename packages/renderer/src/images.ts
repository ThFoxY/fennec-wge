/**
 * What the renderer needs to know about images (docs/adr/0048): their filtering and the
 * rectangle of each cell.
 */
import type { ImageFiltering, ImageGrid, TextureFiltering } from "@fennec-wge/runtime";

/** A rectangle in an image, in pixels. */
export interface ImageRegion {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The filtering an image is drawn with: its own, or the project's. */
export function resolveFiltering(
  image: ImageFiltering,
  project: TextureFiltering,
): TextureFiltering {
  return image === "project" ? project : image;
}

/**
 * The rectangle of a cell of a grid. Cells are numbered from 0, left to right, then top to
 * bottom. Throws a `RangeError` for a cell outside the grid.
 */
export function cellRegion(grid: ImageGrid, cell: number): ImageRegion {
  if (!Number.isInteger(cell) || cell < 0 || cell >= grid.columns * grid.rows) {
    throw new RangeError(
      `The grid has cells 0 to ${grid.columns * grid.rows - 1}, so there is no cell ${cell}`,
    );
  }
  const column = cell % grid.columns;
  const row = Math.floor(cell / grid.columns);
  return {
    x: grid.offsetX + column * (grid.cellWidth + grid.spacingX),
    y: grid.offsetY + row * (grid.cellHeight + grid.spacingY),
    width: grid.cellWidth,
    height: grid.cellHeight,
  };
}

/** The size, in pixels, an image must have at least for its grid to fit in it. */
export function gridSize(grid: ImageGrid): { readonly width: number; readonly height: number } {
  return {
    width: grid.offsetX + grid.columns * grid.cellWidth + (grid.columns - 1) * grid.spacingX,
    height: grid.offsetY + grid.rows * grid.cellHeight + (grid.rows - 1) * grid.spacingY,
  };
}
