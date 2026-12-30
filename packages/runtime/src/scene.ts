/**
 * Starts a game from its project data: checks every object with its plugin, then creates
 * the start scene and its instances, and runs its event sheet (docs/adr/0046, docs/adr/0050,
 * docs/adr/0054).
 */

import { setCollisionImages } from "./collisions.ts";
import { EventLibrary, type EventProvider, type EventSystemFactory } from "./events.ts";
import { Game, type System } from "./game.ts";
import type { GameData, GameObject, GameScene, ImageSettings } from "./game-data.ts";
import type { BehaviorType, ObjectType, PropertyIssue } from "./object-type.ts";
import {
  Camera,
  GameVariablesHolder,
  Position,
  Scene,
  SceneInstance,
  Size,
  Variables,
} from "./scene-components.ts";
import type { World } from "./world.ts";

export {
  Camera,
  GameVariablesHolder,
  Label,
  Position,
  Scene,
  SceneInstance,
  Size,
  Sprite,
  Variables,
} from "./scene-components.ts";
export { gameVariablesEntity, sceneEntity } from "./scene-entities.ts";

/** Thrown when project data cannot start a game; the message says what to fix. */
export class GameDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GameDataError";
  }
}

/** What `createGame` needs. */
export interface CreateGameOptions {
  /** The project, such as a project loaded by `@fennec-wge/format`. */
  readonly data: GameData;
  /** The object types the game may use, from plugins. */
  readonly objectTypes: readonly ObjectType[];
  /** The behavior types objects may have, from plugins (docs/adr/0062). */
  readonly behaviorTypes?: readonly BehaviorType[];
  /** The random generator's seed: an integer from 0 to 2^32 − 1. */
  readonly seed: number;
  /** ID of the scene to start; the project's first scene by default. */
  readonly sceneId?: string;
  /** The game's own systems. They run each tick after the event sheet. */
  readonly systems?: readonly System[];
  /** The global conditions and actions event sheets may use, such as `Keyboard`. */
  readonly providers?: readonly EventProvider[];
  /** The compiled event sheet of the scene: it runs first in each tick. */
  readonly events?: EventSystemFactory;
}

/**
 * Creates a game that starts in a scene of a project. Every object of the project must have
 * a type among `objectTypes`, and every behavior a type among `behaviorTypes`, with valid
 * properties. Each tick runs the systems of each behavior type, in the order of
 * `behaviorTypes`, then the event sheet, then the game's own systems, then the systems of
 * each object type, in the order of `objectTypes`.
 */
export function createGame(options: CreateGameOptions): Game {
  const { data } = options;
  const types = typesByName(options.objectTypes);
  const behaviorTypes = typesByName(options.behaviorTypes ?? [], "behavior type");
  const behaviorsByType = new Map<string, Map<string, unknown>>(
    (options.behaviorTypes ?? []).map((behaviorType) => [behaviorType.type, new Map()]),
  );
  /** Each object's behaviors with their parsed properties, in the object's order. */
  const behaviors = new Map<string, { type: BehaviorType; properties: unknown }[]>();
  const images = new Map<string, ImageSettings>(
    data.images.map((image) => [image.path, image.settings]),
  );
  const parsed = new Map<string, unknown>();
  const byType = new Map<string, Map<string, unknown>>(
    options.objectTypes.map((objectType) => [objectType.type, new Map()]),
  );
  const errors: string[] = [];
  for (const object of data.objects) {
    const objectType = types.get(object.type);
    if (objectType === undefined) {
      errors.push(
        `The object "${object.name}" has the type ${object.type}, which no plugin gives. Known types: ${[...types.keys()].join(", ") || "none"}`,
      );
      continue;
    }
    const result = objectType.parse(object.properties, { images });
    if (!result.ok) {
      errors.push(...result.issues.map((issue) => describeIssue(object, issue)));
      continue;
    }
    parsed.set(object.id, result.properties);
    byType.get(object.type)?.set(object.id, result.properties);
    const own: { type: BehaviorType; properties: unknown }[] = [];
    for (const behavior of object.behaviors ?? []) {
      const behaviorType = behaviorTypes.get(behavior.type);
      if (behaviorType === undefined) {
        errors.push(
          `The behavior ${behavior.name} of "${object.name}" has the type ${behavior.type}, which no plugin gives. Known behavior types: ${[...behaviorTypes.keys()].join(", ") || "none"}`,
        );
        continue;
      }
      const behaviorResult = behaviorType.parse(behavior.properties, { images });
      if (!behaviorResult.ok) {
        errors.push(
          ...behaviorResult.issues.map((issue) =>
            describeIssue(object, issue, `behaviors.${behavior.name}.properties`),
          ),
        );
        continue;
      }
      own.push({ type: behaviorType, properties: behaviorResult.properties });
      behaviorsByType.get(behavior.type)?.set(object.id, behaviorResult.properties);
    }
    behaviors.set(object.id, own);
  }
  if (errors.length > 0) {
    throw new GameDataError(`The project cannot start:\n- ${errors.join("\n- ")}`);
  }

  const { sceneId } = options;
  const scene =
    sceneId === undefined
      ? data.scenes[0]
      : data.scenes.find((candidate) => candidate.definition.id === sceneId);
  if (scene === undefined) {
    throw new GameDataError(
      sceneId === undefined
        ? "The project has no scene to start with"
        : `The project has no scene with the ID "${sceneId}"`,
    );
  }
  const typeSystems = options.objectTypes.flatMap(
    (objectType) => objectType.systems?.(byType.get(objectType.type) ?? new Map()) ?? [],
  );
  const behaviorSystems = (options.behaviorTypes ?? []).flatMap(
    (behaviorType) =>
      behaviorType.systems?.(behaviorsByType.get(behaviorType.type) ?? new Map()) ?? [],
  );
  const events =
    options.events === undefined
      ? []
      : [
          options.events(
            new EventLibrary(
              data.objects,
              options.objectTypes,
              options.providers ?? [],
              options.behaviorTypes ?? [],
            ),
          ),
        ];
  return new Game({
    seed: options.seed,
    systems: [...behaviorSystems, ...events, ...(options.systems ?? []), ...typeSystems],
    setup: (game) => {
      setCollisionImages(game.world, data.images);
      startScene(game.world, data, scene, types, parsed, behaviors);
    },
  });
}

function typesByName<T extends { readonly type: string }>(
  list: readonly T[],
  kind = "object type",
): Map<string, T> {
  const types = new Map<string, T>();
  for (const item of list) {
    if (types.has(item.type)) {
      throw new TypeError(`Two ${kind}s are named ${item.type}: give each its own name`);
    }
    types.set(item.type, item);
  }
  return types;
}

function describeIssue(object: GameObject, issue: PropertyIssue, start = "properties"): string {
  const path = [start, ...issue.path]
    .map((key, index) => (typeof key === "number" ? `[${key}]` : index === 0 ? key : `.${key}`))
    .join("");
  return `The object "${object.name}" (${object.type}): ${path}: ${issue.message}`;
}

/**
 * Creates the scene's entity, then one entity per instance, in the order given, then the
 * entity of the game's variables.
 */
function startScene(
  world: World,
  data: GameData,
  scene: GameScene,
  types: ReadonlyMap<string, ObjectType>,
  parsed: ReadonlyMap<string, unknown>,
  behaviors: ReadonlyMap<string, readonly { type: BehaviorType; properties: unknown }[]>,
): void {
  const { definition } = scene;
  const { width, height } = data.manifest.settings;
  const self = world.create();
  world.add(self, Scene, {
    id: definition.id,
    width: definition.width,
    height: definition.height,
    backgroundColor: definition.backgroundColor,
    layersFollowCamera: definition.layers.map((layer) => layer.followsCamera !== false),
  });
  world.add(self, Camera, { x: width / 2, y: height / 2 });
  world.add(self, Variables, { ...definition.variables });

  const layers = new Map(definition.layers.map((layer, index) => [layer.id, index]));
  const objects = new Map(data.objects.map((object) => [object.id, object]));
  for (const instance of scene.instances) {
    const object = objects.get(instance.objectId);
    const layer = layers.get(instance.layerId);
    if (object === undefined || layer === undefined) {
      throw new GameDataError(
        `The instance "${instance.id}" of the scene "${definition.name}" uses an object or layer that does not exist. Run fennec check`,
      );
    }
    const entity = world.create();
    world.add(entity, SceneInstance, { id: instance.id, objectId: object.id, layer });
    world.add(entity, Position, { x: instance.x, y: instance.y });
    if (object.variables !== undefined && Object.keys(object.variables).length > 0) {
      world.add(entity, Variables, { ...object.variables, ...instance.variables });
    }
    // Every object was parsed above, and has a type, or createGame threw.
    const type = types.get(object.type) as ObjectType;
    const { width, height } = instance;
    if (type.resize !== undefined && width !== undefined && height !== undefined) {
      world.add(entity, Size, { width, height, repeat: type.resize === "repeat" });
    }
    type.create(world, entity, parsed.get(object.id));
    for (const behavior of behaviors.get(object.id) ?? []) {
      behavior.type.create(world, entity, behavior.properties);
    }
  }
  const game = world.create();
  world.add(game, GameVariablesHolder, {});
  world.add(game, Variables, { ...data.manifest.variables });
}
