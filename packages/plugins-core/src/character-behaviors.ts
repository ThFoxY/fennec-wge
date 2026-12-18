/**
 * The 8-direction and platform behaviors (docs/adr/0063): ready-made movement that stops
 * at solids, with default controls on every keyboard layout.
 */
import {
  type BehaviorType,
  type ComponentType,
  defineComponent,
  type Entity,
  type Game,
  type InstanceAction,
  type InstanceCondition,
  type InstanceValue,
  type JsonValue,
  type ParseResult,
  SceneInstance,
  TICK_SECONDS,
} from "@fennec-wge/runtime";
import { numberParameter, stringParameter } from "./parameters.ts";
import { IssueList, readBoolean, readNumber, readObject } from "./properties.ts";
import { approach, isOnSolid, moveAgainstSolids } from "./solid-movement.ts";

/** Properties of the 8-direction behavior: speeds in pixels per second. */
export interface EightDirectionProperties {
  readonly maxSpeed: number;
  /** Pixels per second gained each second while a control is held. */
  readonly acceleration: number;
  /** Pixels per second lost each second once no control is held. */
  readonly deceleration: number;
  /** Arrow keys and W, A, S, D by position; false to drive it with `simulateControl` only. */
  readonly defaultControls: boolean;
}

/** Properties of the platform behavior: speeds in pixels per second. */
export interface PlatformProperties extends EightDirectionProperties {
  /** Pixels per second gained downward each second while in the air. */
  readonly gravity: number;
  /** Upward speed at the start of a jump. */
  readonly jumpSpeed: number;
  readonly maxFallSpeed: number;
}

/** The state of an 8-direction character: its speed, and controls asked by events. */
export const EightDirectionState = defineComponent<{
  speedX: number;
  speedY: number;
  maxSpeed: number;
  controls: string[];
}>("fennec.eight-direction");

/** The state of a platform character. */
export const PlatformState = defineComponent<{
  speedX: number;
  speedY: number;
  maxSpeed: number;
  jumpSpeed: number;
  gravity: number;
  onFloor: boolean;
  controls: string[];
}>("fennec.platform");

const EIGHT_DIRECTION_DEFAULTS: EightDirectionProperties = {
  maxSpeed: 120,
  acceleration: 1200,
  deceleration: 1200,
  defaultControls: true,
};

const PLATFORM_DEFAULTS: PlatformProperties = {
  maxSpeed: 120,
  acceleration: 1000,
  deceleration: 1000,
  defaultControls: true,
  gravity: 900,
  jumpSpeed: 300,
  maxFallSpeed: 500,
};

/** The largest speed, acceleration or gravity a property may give. */
const MAX_RATE = 100_000;

/** Reads properties shaped like `defaults`: each one optional, of the same type. */
function readProperties<T extends object>(
  properties: Readonly<Record<string, JsonValue>>,
  defaults: T,
): ParseResult<T> {
  const issues = new IssueList();
  const entries = Object.entries(defaults);
  readObject(properties, [], Object.fromEntries(entries.map(([key]) => [key, false])), issues);
  const read = entries.map(([key, fallback]) => {
    const value = properties[key];
    if (value === undefined) return [key, fallback];
    return [
      key,
      typeof fallback === "boolean"
        ? readBoolean(value, [key], issues)
        : readNumber(value, [key], 0, MAX_RATE, issues),
    ];
  });
  return issues.issues.length > 0
    ? { ok: false, issues: issues.issues }
    : { ok: true, properties: Object.fromEntries(read) as T };
}

/** Keys found by position, so that they work on every layout. */
const KEYS: Readonly<Record<string, readonly string[]>> = {
  left: ["ArrowLeft", "KeyA"],
  right: ["ArrowRight", "KeyD"],
  up: ["ArrowUp", "KeyW"],
  down: ["ArrowDown", "KeyS"],
  jump: ["Space", "ArrowUp", "KeyW"],
};

/** Tells whether a control is on: asked by an event last tick, or by its keys. */
function control(game: Game, state: { controls: string[] }, keys: boolean, name: string): boolean {
  if (state.controls.includes(name)) return true;
  if (!keys) return false;
  const codes = KEYS[name] ?? [];
  return name === "jump"
    ? codes.some((code) => game.keyboard.wasPositionPressed(code))
    : codes.some((code) => game.keyboard.isPositionDown(code));
}

/** -1, 0 or 1, from two opposite controls. */
function direction(negative: boolean, positive: boolean): number {
  return (positive ? 1 : 0) - (negative ? 1 : 0);
}

/** Runs `step` on each instance with `state` of an object that has the behavior. */
function eachCharacter<P, S extends object>(
  game: Game,
  objects: ReadonlyMap<string, P>,
  state: ComponentType<S>,
  step: (entity: Entity, properties: P, data: S) => void,
): void {
  for (const entity of game.world.query(state, SceneInstance)) {
    const objectId = game.world.get(entity, SceneInstance)?.objectId ?? "";
    const properties = objects.get(objectId);
    const data = game.world.get(entity, state);
    if (properties !== undefined && data !== undefined) step(entity, properties, data);
  }
}

type SpeedState = { speedX: number; speedY: number; maxSpeed: number; controls: string[] };

/** The members both behaviors have. */
function sharedMembers(
  state: typeof EightDirectionState | typeof PlatformState,
  controls: readonly string[],
): {
  conditions: Record<string, InstanceCondition>;
  actions: Record<string, InstanceAction>;
  values: Record<string, InstanceValue>;
} {
  const read = (game: Game, entity: Entity): SpeedState | undefined =>
    game.world.get(entity, state);
  const speed = (axis: "speedX" | "speedY"): InstanceValue => ({
    description: `The ${axis === "speedX" ? "horizontal speed, right" : "vertical speed, down"} positive, in pixels per second.`,
    parameters: [],
    returns: "number",
    get: (game, entity) => read(game, entity)?.[axis] ?? 0,
  });
  return {
    conditions: {
      isMoving: {
        description: "Is the instance moving?",
        parameters: [],
        test: (game, entity) => {
          const data = read(game, entity);
          return data !== undefined && (data.speedX !== 0 || data.speedY !== 0);
        },
      },
    },
    actions: {
      simulateControl: {
        description: "Acts as if a control were held at the next tick, or a jump pressed.",
        parameters: [stringParameter("control", `One of: ${controls.join(", ")}.`, controls)],
        run: (game, entity, [name]) => {
          read(game, entity)?.controls.push(name as string);
        },
      },
      setMaxSpeed: {
        description: "Changes the top speed, in pixels per second.",
        parameters: [numberParameter("speed", "The new top speed; 0 or more.")],
        run: (game, entity, [value]) => {
          const data = read(game, entity);
          if (data !== undefined) data.maxSpeed = Math.max(0, value as number);
        },
      },
      stop: {
        description: "Stops the instance at once.",
        parameters: [],
        run: (game, entity) => {
          const data = read(game, entity);
          if (data === undefined) return;
          data.speedX = 0;
          data.speedY = 0;
        },
      },
    },
    values: { speedX: speed("speedX"), speedY: speed("speedY") },
  };
}

/** Moves toward a target speed on one axis: accelerating, or slowing once released. */
function accelerate(speed: number, wanted: number, properties: EightDirectionProperties): number {
  const rate = wanted === 0 ? properties.deceleration : properties.acceleration;
  return approach(speed, wanted, rate * TICK_SECONDS);
}

const EIGHT_DIRECTION_MEMBERS = sharedMembers(EightDirectionState, ["left", "right", "up", "down"]);

/** The 8-direction behavior type (`fennec.eight-direction`). */
export const EightDirectionBehavior: BehaviorType<EightDirectionProperties> = {
  type: "fennec.eight-direction",
  parse: (properties) => readProperties(properties, EIGHT_DIRECTION_DEFAULTS),
  create(world, entity, properties) {
    world.add(entity, EightDirectionState, {
      speedX: 0,
      speedY: 0,
      maxSpeed: properties.maxSpeed,
      controls: [],
    });
  },
  systems: (objects) => [
    {
      name: "fennec.eight-direction.move",
      run: (game) =>
        eachCharacter(game, objects, EightDirectionState, (entity, properties, state) => {
          const on = (name: string) => control(game, state, properties.defaultControls, name);
          let x = direction(on("left"), on("right"));
          let y = direction(on("up"), on("down"));
          // As fast on a diagonal as straight.
          if (x !== 0 && y !== 0) {
            x *= Math.SQRT1_2;
            y *= Math.SQRT1_2;
          }
          state.controls = [];
          state.speedX = accelerate(state.speedX, x * state.maxSpeed, properties);
          state.speedY = accelerate(state.speedY, y * state.maxSpeed, properties);
          const dx = state.speedX * TICK_SECONDS;
          const dy = state.speedY * TICK_SECONDS;
          const blocked = moveAgainstSolids(game, entity, dx, dy);
          if (blocked.x) state.speedX = 0;
          if (blocked.y) state.speedY = 0;
        }),
    },
  ],
  ...EIGHT_DIRECTION_MEMBERS,
};

const PLATFORM_MEMBERS = sharedMembers(PlatformState, ["left", "right", "jump"]);

/** A platform state condition. */
function platformCondition(
  description: string,
  test: (state: { onFloor: boolean; speedY: number }) => boolean,
): InstanceCondition {
  return {
    description,
    parameters: [],
    test: (game, entity) => {
      const state = game.world.get(entity, PlatformState);
      return state !== undefined && test(state);
    },
  };
}

/** A platform action that sets a rate of 0 or more. */
function platformSetter(
  description: string,
  key: "jumpSpeed" | "gravity",
  parameter: string,
): InstanceAction {
  return {
    description,
    parameters: [numberParameter(parameter, "The new value, in pixels per second; 0 or more.")],
    run: (game, entity, [value]) => {
      const state = game.world.get(entity, PlatformState);
      if (state !== undefined) state[key] = Math.max(0, value as number);
    },
  };
}

/** The platform behavior type (`fennec.platform`). */
export const PlatformBehavior: BehaviorType<PlatformProperties> = {
  type: "fennec.platform",
  parse: (properties) => readProperties(properties, PLATFORM_DEFAULTS),
  create(world, entity, properties) {
    world.add(entity, PlatformState, {
      speedX: 0,
      speedY: 0,
      maxSpeed: properties.maxSpeed,
      jumpSpeed: properties.jumpSpeed,
      gravity: properties.gravity,
      onFloor: false,
      controls: [],
    });
  },
  systems: (objects) => [
    {
      name: "fennec.platform.move",
      run: (game) =>
        eachCharacter(game, objects, PlatformState, (entity, properties, state) => {
          const on = (name: string) => control(game, state, properties.defaultControls, name);
          const x = direction(on("left"), on("right"));
          const jump = on("jump");
          state.controls = [];
          state.speedX = accelerate(state.speedX, x * state.maxSpeed, properties);
          const floor = isOnSolid(game, entity);
          if (floor && jump) state.speedY = -state.jumpSpeed;
          else if (floor && state.speedY > 0) state.speedY = 0;
          if (!floor || state.speedY < 0) {
            state.speedY = Math.min(
              state.speedY + state.gravity * TICK_SECONDS,
              properties.maxFallSpeed,
            );
          }
          const dx = state.speedX * TICK_SECONDS;
          const dy = state.speedY * TICK_SECONDS;
          const blocked = moveAgainstSolids(game, entity, dx, dy);
          if (blocked.x) state.speedX = 0;
          if (blocked.y) state.speedY = 0;
          state.onFloor = isOnSolid(game, entity);
        }),
    },
  ],
  conditions: {
    ...PLATFORM_MEMBERS.conditions,
    isOnFloor: platformCondition("Is the instance standing on a solid?", (state) => state.onFloor),
    isJumping: platformCondition(
      "Is the instance in the air, going up?",
      (state) => !state.onFloor && state.speedY < 0,
    ),
    isFalling: platformCondition(
      "Is the instance in the air, going down?",
      (state) => !state.onFloor && state.speedY > 0,
    ),
  },
  actions: {
    ...PLATFORM_MEMBERS.actions,
    setJumpSpeed: platformSetter("Changes the speed a jump starts with.", "jumpSpeed", "speed"),
    setGravity: platformSetter(
      "Changes the gravity: how much faster the instance falls each second.",
      "gravity",
      "gravity",
    ),
  },
  values: PLATFORM_MEMBERS.values,
};
