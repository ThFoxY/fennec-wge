/**
 * Conditions, actions and values on the position of instances, and `destroy`, shared by
 * every built-in object (docs/adr/0055, docs/adr/0057). Positions are in scene pixels: the
 * top-left corner.
 */
import {
  Camera,
  type Entity,
  type Game,
  type InstanceAction,
  type InstanceCondition,
  type InstanceValue,
  overlappingPairs,
  type PairCondition,
  Position,
  Scene,
  sceneEntity,
  TICK_SECONDS,
} from "@fennec-wge/runtime";
import { numberParameter, objectParameter, stringParameter } from "./parameters.ts";

/** How `compareX` and `compareY` compare. */
export const COMPARISONS = ["=", "!=", "<", "<=", ">", ">="] as const;

const OPERATOR = stringParameter("operator", "How to compare: =, !=, <, <=, > or >=.", COMPARISONS);

function compare(value: number, operator: string, other: number): boolean {
  switch (operator) {
    case "=":
      return value === other;
    case "!=":
      return value !== other;
    case "<":
      return value < other;
    case "<=":
      return value <= other;
    case ">":
      return value > other;
    default:
      return value >= other;
  }
}

/** The position of an instance; every instance of a scene has one. */
function positionOf(game: Game, entity: Entity): { x: number; y: number } {
  const position = game.world.get(entity, Position);
  if (position === undefined) throw new Error(`The entity ${entity} has no position`);
  return position;
}

function compareAxis(axis: "x" | "y"): InstanceCondition {
  return {
    description: `Compares the instance's ${axis} position, in pixels, with a value.`,
    parameters: [OPERATOR, numberParameter("value", `The ${axis} position to compare with.`)],
    test: (game, entity, [operator, value]) =>
      compare(positionOf(game, entity)[axis], operator as string, value as number),
  };
}

/** Conditions every instance with a position has. */
export const POSITION_CONDITIONS: Readonly<Record<string, InstanceCondition | PairCondition>> = {
  collidesWith: {
    description:
      "Does the instance touch an instance of the other object? Their pictures' rectangles overlap; touching edges do not count. Picks the instances of both objects.",
    parameters: [objectParameter("other", "The other object; its picked instances count.")],
    pairs: (game, owners, others) => overlappingPairs(game.world, owners, others),
  },
  compareX: compareAxis("x"),
  compareY: compareAxis("y"),
  isNear: {
    description:
      "Is an instance of the other object at most this far? Measured between their positions, their top-left corners.",
    parameters: [
      objectParameter("other", "The other object; its picked instances count."),
      numberParameter("distance", "The largest distance, in pixels."),
    ],
    test: (game, entity, [others, distance]) => {
      if ((distance as number) < 0) return false;
      const here = positionOf(game, entity);
      const limit = (distance as number) ** 2;
      for (const other of others as readonly Entity[]) {
        if (other === entity) continue;
        const there = positionOf(game, other);
        const dx = there.x - here.x;
        const dy = there.y - here.y;
        if (dx * dx + dy * dy <= limit) return true;
      }
      return false;
    },
  },
};

function axisValue(axis: "x" | "y"): InstanceValue {
  return {
    description: `The instance's ${axis} position, in pixels.`,
    parameters: [],
    returns: "number",
    get: (game, entity) => positionOf(game, entity)[axis],
  };
}

/** Values every instance with a position has. */
export const POSITION_VALUES: Readonly<Record<string, InstanceValue>> = {
  x: axisValue("x"),
  y: axisValue("y"),
};

/** Actions every built-in instance has, whatever its type. */
export const INSTANCE_ACTIONS: Readonly<Record<string, InstanceAction>> = {
  destroy: {
    description: "Destroys the instance at once: later conditions and actions of the tick skip it.",
    parameters: [],
    run: (game, entity) => {
      game.world.destroy(entity);
    },
  },
};

/** Actions every instance with a position has. */
export const POSITION_ACTIONS: Readonly<Record<string, InstanceAction>> = {
  setPosition: {
    description: "Puts the instance at a position, in pixels.",
    parameters: [numberParameter("x", "The new x."), numberParameter("y", "The new y.")],
    run: (game, entity, [x, y]) => {
      const position = positionOf(game, entity);
      position.x = x as number;
      position.y = y as number;
    },
  },
  moveBy: {
    description: "Moves the instance by a distance, in pixels, once.",
    parameters: [
      numberParameter("x", "The distance right; negative to go left."),
      numberParameter("y", "The distance down; negative to go up."),
    ],
    run: (game, entity, [x, y]) => {
      const position = positionOf(game, entity);
      position.x += x as number;
      position.y += y as number;
    },
  },
  moveAtSpeed: {
    description:
      "Moves the instance at a speed, in pixels per second, for this tick: run it each tick to keep moving.",
    parameters: [
      numberParameter("x", "The speed right, in pixels per second; negative to go left."),
      numberParameter("y", "The speed down, in pixels per second; negative to go up."),
    ],
    run: (game, entity, [x, y]) => {
      const position = positionOf(game, entity);
      position.x += (x as number) * TICK_SECONDS;
      position.y += (y as number) * TICK_SECONDS;
    },
  },
  keepInScene: {
    description:
      "Moves the instance back inside the scene, given its size: its box from its position must fit.",
    parameters: [
      numberParameter("width", "The instance's width, in pixels."),
      numberParameter("height", "The instance's height, in pixels."),
    ],
    run: (game, entity, [width, height]) => {
      const self = sceneEntity(game.world);
      const scene = self === undefined ? undefined : game.world.get(self, Scene);
      if (scene === undefined) return;
      const position = positionOf(game, entity);
      position.x = Math.max(0, Math.min(position.x, scene.width - (width as number)));
      position.y = Math.max(0, Math.min(position.y, scene.height - (height as number)));
    },
  },
  centerCamera: {
    description:
      "Centers the camera on the instance's position plus an offset: give half its size to center on its middle.",
    parameters: [
      numberParameter("offsetX", "Pixels right of the instance's position."),
      numberParameter("offsetY", "Pixels below the instance's position."),
    ],
    run: (game, entity, [offsetX, offsetY]) => {
      const self = sceneEntity(game.world);
      const camera = self === undefined ? undefined : game.world.get(self, Camera);
      if (camera === undefined) return;
      const position = positionOf(game, entity);
      camera.x = position.x + (offsetX as number);
      camera.y = position.y + (offsetY as number);
    },
  },
};
