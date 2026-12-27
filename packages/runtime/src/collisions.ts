/**
 * Collisions between the rectangles of the images instances show (docs/adr/0061).
 */
import type { GameImage } from "./game-data.ts";
import { Position, Size, Sprite } from "./scene-components.ts";
import type { Entity, World } from "./world.ts";

/** A rectangle, in scene pixels: its top-left corner and its size. */
export interface Rectangle {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The images of the game each world runs, by path: set when the game is created. */
const imagesOf = new WeakMap<World, ReadonlyMap<string, GameImage>>();

/** Tells collisions which images a world's sprites show. `createGame` calls it. */
export function setCollisionImages(world: World, images: readonly GameImage[]): void {
  imagesOf.set(world, new Map(images.map((image) => [image.path, image])));
}

/**
 * The rectangle an instance collides with: the image or grid cell its sprite shows, or the
 * instance's own size, at its position. Undefined for an entity without a sprite or a
 * position, such as a Text.
 */
export function rectangleOf(world: World, entity: Entity): Rectangle | undefined {
  const sprite = world.get(entity, Sprite);
  const position = world.get(entity, Position);
  if (sprite === undefined || position === undefined) return undefined;
  const size = world.get(entity, Size);
  if (size !== undefined) {
    return { x: position.x, y: position.y, width: size.width, height: size.height };
  }
  const image = imagesOf.get(world)?.get(sprite.image);
  const grid = image?.settings.grid;
  if (grid !== undefined && grid !== null) {
    return { x: position.x, y: position.y, width: grid.cellWidth, height: grid.cellHeight };
  }
  if (image?.width === undefined || image.height === undefined) {
    throw new Error(
      `The size of the image ${sprite.image} is unknown, so it cannot collide: load the project with its image headers (docs/adr/0061)`,
    );
  }
  return { x: position.x, y: position.y, width: image.width, height: image.height };
}

/** Tells whether two rectangles share an area: touching edges do not. */
export function overlaps(a: Rectangle, b: Rectangle): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Side of a grid cell, in pixels. */
const CELL = 64;

/** The farthest cell from 0 a rectangle may touch to be in a grid: 2^40 cells, 2^46 pixels. */
const MAX_CELL_INDEX = 2 ** 40;

/**
 * The most cells a rectangle is put in, or searched in: a row of 128 on two rows of cells. The
 * largest instance would fill hundreds of millions (docs/adr/0071).
 */
const MAX_CELLS = 256;

/**
 * The rectangles of some entities, as they are when it is built, sorted into square cells,
 * so that a search looks only at the cells a rectangle covers.
 */
export class SpatialGrid {
  private readonly cells = new Map<number, Map<number, Entity[]>>();
  private readonly rectangles = new Map<Entity, Rectangle>();
  /** Entities that cover too many cells to be in them: every search looks at each. */
  private readonly large: Entity[] = [];

  /** Entities without a rectangle are left out. */
  constructor(world: World, entities: Iterable<Entity>) {
    for (const entity of entities) {
      const rectangle = rectangleOf(world, entity);
      if (rectangle === undefined) continue;
      this.rectangles.set(entity, rectangle);
      const fits = this.forCells(rectangle, (column, row) => {
        let rows = this.cells.get(column);
        if (rows === undefined) {
          rows = new Map();
          this.cells.set(column, rows);
        }
        const cell = rows.get(row);
        if (cell === undefined) rows.set(row, [entity]);
        else cell.push(entity);
      });
      if (!fits) this.large.push(entity);
    }
  }

  /** The rectangle an entity had when the grid was built. */
  rectangle(entity: Entity): Rectangle | undefined {
    return this.rectangles.get(entity);
  }

  /** The entities whose rectangle overlaps this one, in creation order. */
  search(rectangle: Rectangle): Entity[] {
    const found = new Set<Entity>();
    const look = (entities: Iterable<Entity>) => {
      for (const entity of entities) {
        if (!found.has(entity) && overlaps(rectangle, this.rectangles.get(entity) as Rectangle)) {
          found.add(entity);
        }
      }
    };
    const fits = this.forCells(rectangle, (column, row) => {
      look(this.cells.get(column)?.get(row) ?? []);
    });
    // With too many cells to visit, looking at every entity is cheaper.
    look(fits ? this.large : this.rectangles.keys());
    // Entities are numbered in creation order, and never reused.
    return [...found].sort((a, b) => a - b);
  }

  /** Visits the cells a rectangle covers; false, with no visit, when they are too many. */
  private forCells(rectangle: Rectangle, visit: (column: number, row: number) => void): boolean {
    const left = Math.floor(rectangle.x / CELL);
    const right = Math.floor((rectangle.x + rectangle.width) / CELL);
    const top = Math.floor(rectangle.y / CELL);
    const bottom = Math.floor((rectangle.y + rectangle.height) / CELL);
    // Past this, column++ no longer changes the number and the loop would never end: an
    // instance that far away, or at an infinite or NaN position, is in no cell.
    if (![left, right, top, bottom].every((index) => Math.abs(index) <= MAX_CELL_INDEX))
      return true;
    if ((right - left + 1) * (bottom - top + 1) > MAX_CELLS) return false;
    for (let column = left; column <= right; column++) {
      for (let row = top; row <= bottom; row++) visit(column, row);
    }
    return true;
  }
}

/**
 * Every pair of an instance of `owners` and an instance of `others` whose rectangles
 * overlap, an instance never with itself, in creation order of `owners`.
 */
export function overlappingPairs(
  world: World,
  owners: readonly Entity[],
  others: readonly Entity[],
): [Entity, Entity][] {
  const grid = new SpatialGrid(world, others);
  const pairs: [Entity, Entity][] = [];
  for (const owner of owners) {
    const rectangle = rectangleOf(world, owner);
    if (rectangle === undefined) continue;
    for (const other of grid.search(rectangle)) {
      if (other !== owner) pairs.push([owner, other]);
    }
  }
  return pairs;
}
