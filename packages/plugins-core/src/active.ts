/**
 * The Active object (`fennec.active`): an animated sprite (docs/adr/0049). Its animation
 * moves on in game ticks, so it is part of the game state, the same in every replay.
 */
import {
  defineComponent,
  type Entity,
  type ImageSettings,
  type InstanceAction,
  type InstanceCondition,
  type JsonValue,
  type ObjectType,
  type ParameterInfo,
  SceneInstance,
  Sprite,
  TICK_RATE,
  type World,
} from "@fennec-wge/runtime";
import { booleanParameter, stringParameter } from "./parameters.ts";
import {
  INSTANCE_ACTIONS,
  POSITION_ACTIONS,
  POSITION_CONDITIONS,
  POSITION_VALUES,
} from "./position-events.ts";
import {
  IssueList,
  type Picture,
  type PropertyPath,
  readBoolean,
  readName,
  readNumber,
  readObject,
  readPicture,
} from "./properties.ts";

/** Largest animation speed, in frames per second. */
export const MAX_ANIMATION_FPS = 1000;

/** An animation: its frames, its speed, and whether it starts over at the end. */
export interface AnimationDefinition {
  readonly frames: readonly Picture[];
  /** Frames per second, whatever the tick rate. */
  readonly fps: number;
  readonly loop: boolean;
}

/** Properties of an Active, as read from its object file. */
export interface ActiveProperties {
  /** Animations, by name. */
  readonly animations: ReadonlyMap<string, AnimationDefinition>;
  /** The animation every new instance plays. */
  readonly startAnimation: string;
}

/** Where an Active is in its animation. */
export const Animation = defineComponent<{
  /** Name of the animation playing. */
  name: string;
  /** Ticks since it started. */
  ticks: number;
  /** Index of the frame shown, from 0. */
  frame: number;
  /** True once an animation that does not loop has shown its last frame for its time. */
  finished: boolean;
}>("fennec.animation");

const ANIMATION_NAME: ParameterInfo = {
  ...stringParameter("name", "The animation's name."),
  keysOf: "animations",
};

/** The Active object type. */
export const ActiveObject: ObjectType<ActiveProperties> = {
  type: "fennec.active",
  resize: "stretch",
  parse(properties, { images }) {
    const issues = new IssueList();
    const root = readObject(properties, [], { animations: true, startAnimation: true }, issues);
    if (root === undefined) return { ok: false, issues: issues.issues };
    const animations = new Map<string, AnimationDefinition>();
    const list = root["animations"];
    const entries = isPlainObject(list) ? Object.entries(list) : [];
    if (!isPlainObject(list)) {
      issues.invalid(["animations"], "Expected a JSON object { … } of animations, by name");
    } else if (entries.length === 0) {
      issues.invalid(["animations"], "An Active needs at least one animation");
    }
    for (const [name, value] of entries) {
      const path = ["animations", name];
      if (readName(name, path, issues) === undefined) continue;
      const animation = readAnimation(value, path, images, issues);
      if (animation !== undefined) animations.set(name, animation);
    }
    const startAnimation = readName(root["startAnimation"], ["startAnimation"], issues);
    if (
      startAnimation !== undefined &&
      entries.length > 0 &&
      !entries.some(([name]) => name === startAnimation)
    ) {
      issues.invalid(["startAnimation"], `There is no animation named "${startAnimation}"`);
    }
    if (issues.issues.length > 0 || startAnimation === undefined) {
      return { ok: false, issues: issues.issues };
    }
    return { ok: true, properties: { animations, startAnimation } };
  },
  create(world, entity, properties) {
    const first = properties.animations.get(properties.startAnimation)?.frames[0];
    // parse checked that the start animation exists and has a frame.
    const picture = first as Picture;
    world.add(entity, Sprite, { image: picture.image, cell: picture.cell, flipX: false });
    world.add(entity, Animation, {
      name: properties.startAnimation,
      ticks: 0,
      frame: 0,
      finished: false,
    });
  },
  systems: (objects) => [
    {
      name: "fennec.active.animate",
      run: (game) => animate(game.world, objects),
    },
  ],
  conditions: {
    ...POSITION_CONDITIONS,
    isFlipped: {
      description: "Is the instance mirrored left to right?",
      parameters: [],
      test: (game, entity) => game.world.get(entity, Sprite)?.flipX === true,
    },
    animationIs: {
      description: "Is this animation playing?",
      parameters: [ANIMATION_NAME],
      test: (game, entity, [name]) => game.world.get(entity, Animation)?.name === name,
    },
    animationFinished: {
      description: "Has an animation that does not loop shown its last frame for its time?",
      parameters: [],
      test: (game, entity) => game.world.get(entity, Animation)?.finished === true,
    },
  } satisfies Record<string, InstanceCondition>,
  values: POSITION_VALUES,
  actions: {
    ...POSITION_ACTIONS,
    ...INSTANCE_ACTIONS,
    playAnimation: {
      description: "Plays an animation from its first frame, unless it is already playing.",
      parameters: [ANIMATION_NAME],
      run: (game, entity, [name]) => playAnimation(game.world, entity, name as string),
    },
    setFlipped: {
      description: "Mirrors the instance left to right, or shows it the right way round.",
      parameters: [booleanParameter("flipped", "true to mirror it, false to undo that.")],
      run: (game, entity, [flipped]) => {
        const sprite = game.world.get(entity, Sprite);
        if (sprite !== undefined) sprite.flipX = flipped as boolean;
      },
    },
  } satisfies Record<string, InstanceAction>,
};

/**
 * Plays an animation from its first frame, unless it is already playing. Called before the
 * `fennec.active.animate` system in a tick, as event code is, its first frame shows at the
 * end of this tick; called after it, at the end of the next one. A name that is not one of
 * the object's animations stops the game at that system, with an error that lists them.
 */
export function playAnimation(world: World, entity: Entity, name: string): void {
  const animation = world.get(entity, Animation);
  if (animation === undefined || animation.name === name) return;
  animation.name = name;
  animation.ticks = 0;
  animation.frame = 0;
  animation.finished = false;
}

/** Shows the frame due for each Active, then moves its animation on by one tick. */
function animate(world: World, objects: ReadonlyMap<string, ActiveProperties>): void {
  world.each([Animation, Sprite, SceneInstance], (_entity, animation, sprite, instance) => {
    const properties = objects.get(instance.objectId);
    if (properties === undefined) return;
    const definition = properties.animations.get(animation.name);
    if (definition === undefined) {
      throw new Error(
        `The Active "${instance.id}" has no animation named "${animation.name}". Its animations: ${[...properties.animations.keys()].join(", ")}`,
      );
    }
    const count = definition.frames.length;
    const reached = Math.floor((animation.ticks * definition.fps) / TICK_RATE);
    if (definition.loop) {
      animation.frame = reached % count;
    } else {
      animation.frame = Math.min(reached, count - 1);
      animation.finished = reached >= count;
    }
    const picture = definition.frames[animation.frame] as Picture;
    sprite.image = picture.image;
    sprite.cell = picture.cell;
    animation.ticks++;
  });
}

function readAnimation(
  value: JsonValue | undefined,
  path: PropertyPath,
  images: ReadonlyMap<string, ImageSettings>,
  issues: IssueList,
): AnimationDefinition | undefined {
  const object = readObject(value, path, { frames: true, fps: true, loop: true }, issues);
  if (object === undefined) return undefined;
  const fps = readNumber(object["fps"], [...path, "fps"], 0, MAX_ANIMATION_FPS, issues);
  const loop = readBoolean(object["loop"], [...path, "loop"], issues);
  const framesValue = object["frames"];
  if (!Array.isArray(framesValue) || framesValue.length === 0) {
    return issues.invalid([...path, "frames"], "Expected a list of at least one frame [ … ]");
  }
  const frames: Picture[] = [];
  (framesValue as readonly JsonValue[]).forEach((frame, index) => {
    const picture = readPicture(frame, [...path, "frames", index], images, issues);
    if (picture !== undefined) frames.push(picture);
  });
  if (fps === undefined || loop === undefined || frames.length !== framesValue.length) {
    return undefined;
  }
  return { frames, fps, loop };
}

function isPlainObject(value: unknown): value is Readonly<Record<string, JsonValue>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
