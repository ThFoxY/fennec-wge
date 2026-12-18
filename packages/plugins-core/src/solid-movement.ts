/**
 * The Solid behavior, and how 8-direction and platform characters move against solids:
 * one axis at a time, stopping at the nearest solid in the way (docs/adr/0063).
 */
import {
  type BehaviorType,
  defineComponent,
  type Entity,
  type Game,
  Position,
  type Rectangle,
  rectangleOf,
  SpatialGrid,
} from "@fennec-wge/runtime";
import { IssueList, readObject } from "./properties.ts";

/** Marks an instance that stops moving characters. */
export const Solid = defineComponent<Record<string, never>>("fennec.solid");

/** The Solid behavior type (`fennec.solid`): no properties. */
export const SolidBehavior: BehaviorType<null> = {
  type: "fennec.solid",
  parse(properties) {
    const issues = new IssueList();
    readObject(properties, [], {}, issues);
    return issues.issues.length > 0
      ? { ok: false, issues: issues.issues }
      : { ok: true, properties: null };
  },
  create(world, entity) {
    world.add(entity, Solid, {});
  },
};

/** How close two edges must be to touch: hides rounding in sums of positions and sizes. */
const EPSILON = 1e-6;

/** The grid of solids of each game, built once per tick, before events move any. */
const grids = new WeakMap<Game, { readonly tick: number; readonly grid: SpatialGrid }>();

function solidsOf(game: Game): SpatialGrid {
  const known = grids.get(game);
  if (known !== undefined && known.tick === game.tick) return known.grid;
  const grid = new SpatialGrid(game.world, game.world.query(Solid));
  grids.set(game, { tick: game.tick, grid });
  return grid;
}

/** Which axes a move was stopped on. */
export interface Blocked {
  readonly x: boolean;
  readonly y: boolean;
}

/**
 * Moves an instance by `dx`, then by `dy`, each stopping at the nearest solid in the way.
 * A solid the instance already overlaps does not stop it, so that it can get out.
 */
export function moveAgainstSolids(game: Game, entity: Entity, dx: number, dy: number): Blocked {
  const position = game.world.get(entity, Position);
  if (position === undefined) return { x: false, y: false };
  const before = rectangleOf(game.world, entity);
  if (before === undefined) {
    position.x += dx;
    position.y += dy;
    return { x: false, y: false };
  }
  const grid = solidsOf(game);
  const x = dx === 0 ? before.x : moveAxis(grid, entity, before, dx, "x");
  position.x = x;
  const after = { ...before, x };
  const y = dy === 0 ? before.y : moveAxis(grid, entity, after, dy, "y");
  position.y = y;
  return { x: x !== before.x + dx, y: y !== before.y + dy };
}

/** Where a move along one axis ends: before the first solid in the swept rectangle. */
function moveAxis(
  grid: SpatialGrid,
  entity: Entity,
  from: Rectangle,
  distance: number,
  axis: "x" | "y",
): number {
  const size = axis === "x" ? from.width : from.height;
  const start = from[axis];
  let end = start + distance;
  for (const solid of grid.search(swept(from, distance, axis))) {
    const other = grid.rectangle(solid) as Rectangle;
    if (solid === entity) continue;
    const otherStart = other[axis];
    const otherEnd = otherStart + (axis === "x" ? other.width : other.height);
    if (distance > 0 && otherStart >= start + size - EPSILON)
      end = Math.min(end, otherStart - size);
    if (distance < 0 && otherEnd <= start + EPSILON) end = Math.max(end, otherEnd);
  }
  return end;
}

/** The rectangle covered by a move, a hair narrower across, so that neighbors do not block. */
function swept(from: Rectangle, distance: number, axis: "x" | "y"): Rectangle {
  return axis === "x"
    ? {
        x: Math.min(from.x, from.x + distance),
        y: from.y + EPSILON,
        width: from.width + Math.abs(distance),
        height: from.height - 2 * EPSILON,
      }
    : {
        x: from.x + EPSILON,
        y: Math.min(from.y, from.y + distance),
        width: from.width - 2 * EPSILON,
        height: from.height + Math.abs(distance),
      };
}

/** Tells whether a solid touches the instance's bottom edge. */
export function isOnSolid(game: Game, entity: Entity): boolean {
  const from = rectangleOf(game.world, entity);
  if (from === undefined) return false;
  const bottom = from.y + from.height;
  const probe = {
    x: from.x + EPSILON,
    y: bottom - EPSILON,
    width: from.width - 2 * EPSILON,
    height: 2 * EPSILON,
  };
  const grid = solidsOf(game);
  return grid.search(probe).some((solid) => {
    const top = (grid.rectangle(solid) as Rectangle).y;
    return solid !== entity && Math.abs(top - bottom) <= EPSILON;
  });
}

/** A speed moved toward `target` by at most `step`. */
export function approach(speed: number, target: number, step: number): number {
  return speed < target ? Math.min(speed + step, target) : Math.max(speed - step, target);
}
