/**
 * Importing an image (docs/adr/0048): where it goes in the project, and its grid.
 */
import { MAX_ASSET_LEVELS } from "@fennec-wge/cli/project-rules";
import { classifyPath, type ImageGrid, type ImageSize, toSlug } from "@fennec-wge/format";
import { gridSize } from "@fennec-wge/renderer";

/** Largest number the format takes in a grid. */
const MAX_GRID_NUMBER = 16_384;

/** Names every system accepts: Windows refuses a final dot or space, and `con`, `nul`… */
export const FOLDER_OR_FILE =
  /^(?!(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$))[a-z0-9_-](?:[a-z0-9 _.-]*[a-z0-9_-])?$/i;

/** The path proposed for a file: `My Hero.PNG` → `assets/my-hero.png`. */
export function suggestImagePath(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const extension = dot > 0 ? fileName.slice(dot).toLowerCase() : "";
  return `assets/${toSlug(stem) || "image"}${extension}`;
}

/** Gives the path for a file the user picked, with a number when the project has it already. */
export function freeImagePath(fileName: string, taken: Iterable<string>): string {
  const used = [...taken];
  const path = suggestImagePath(fileName);
  const dot = path.lastIndexOf(".");
  let free = path;
  for (let next = 2; used.some((other) => other.toLowerCase() === free.toLowerCase()); next++) {
    free = `${path.slice(0, dot)}-${next}${path.slice(dot)}`;
  }
  return free;
}

/** Explains why an image cannot be added at a path, or gives undefined when it can. */
export function imagePathError(path: string, taken: Iterable<string>): string | undefined {
  if (classifyPath(path).kind !== "image") {
    return "Start with assets/ and end with .png, .jpg, .jpeg or .webp";
  }
  const parts = path.split("/");
  if (!parts.every((part) => FOLDER_OR_FILE.test(part))) {
    return "Use letters, digits, spaces and . _ - in names";
  }
  if (parts.length - 1 > MAX_ASSET_LEVELS) return `Use at most ${MAX_ASSET_LEVELS} folders`;
  // Windows and macOS do not tell Hero.png from hero.png.
  const same = [...taken].find((other) => other.toLowerCase() === path.toLowerCase());
  return same === undefined ? undefined : `The project already has ${same}`;
}

/** The grid with as many columns and rows as fit in the image, at least one of each. */
export function fitGrid(grid: ImageGrid, image: ImageSize): ImageGrid {
  const count = (size: number, offset: number, cell: number, spacing: number) =>
    Math.max(1, Math.floor((size - offset + spacing) / (cell + spacing)) || 1);
  return {
    ...grid,
    columns: count(image.width, grid.offsetX, grid.cellWidth, grid.spacingX),
    rows: count(image.height, grid.offsetY, grid.cellHeight, grid.spacingY),
  };
}

/**
 * Changes one number of a grid. The columns and rows follow the cells as long as they are
 * all that fits; a count the user chose stays.
 */
export function changeGrid(
  grid: ImageGrid,
  key: keyof ImageGrid,
  value: number,
  image: ImageSize,
): ImageGrid {
  const changed = { ...grid, [key]: value };
  if (key === "columns" || key === "rows") return changed;
  const before = fitGrid(grid, image);
  const after = fitGrid(changed, image);
  return {
    ...changed,
    columns: grid.columns === before.columns ? after.columns : grid.columns,
    rows: grid.rows === before.rows ? after.rows : grid.rows,
  };
}

/** Explains why a grid cannot cut an image, or gives undefined when it can. */
export function gridError(grid: ImageGrid, image: ImageSize): string | undefined {
  const { cellWidth, cellHeight, columns, rows, offsetX, offsetY, spacingX, spacingY } = grid;
  const whole = (min: number) => (n: number) =>
    Number.isInteger(n) && n >= min && n <= MAX_GRID_NUMBER;
  if (
    ![cellWidth, cellHeight, columns, rows].every(whole(1)) ||
    ![offsetX, offsetY, spacingX, spacingY].every(whole(0))
  ) {
    return `Use whole numbers up to ${MAX_GRID_NUMBER}: from 1 for cells, columns and rows, from 0 for the others`;
  }
  const { width, height } = gridSize(grid);
  if (width <= image.width && height <= image.height) return undefined;
  return `This grid needs ${width} × ${height} pixels; the image has ${image.width} × ${image.height}`;
}

/** The cell of a grid at a point of the image, or undefined between two cells and outside. */
export function cellAt(grid: ImageGrid, x: number, y: number): number | undefined {
  const { cellWidth, cellHeight, columns, rows, offsetX, offsetY, spacingX, spacingY } = grid;
  const column = Math.floor((x - offsetX) / (cellWidth + spacingX));
  const row = Math.floor((y - offsetY) / (cellHeight + spacingY));
  const isIn =
    column >= 0 &&
    column < columns &&
    row >= 0 &&
    row < rows &&
    x - offsetX - column * (cellWidth + spacingX) < cellWidth &&
    y - offsetY - row * (cellHeight + spacingY) < cellHeight;
  return isIn ? row * columns + column : undefined;
}
