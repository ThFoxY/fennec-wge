/**
 * Starts a game from its project data: checks every object with its plugin, then creates
 * the start scene and its instances, and runs its event sheet (docs/adr/0046, docs/adr/0050,
 * docs/adr/0054).
 */

import { EventLibrary, type EventProvider, type EventSystemFactory } from "./events.ts";
import { Game, type System } from "./game.ts";
import type { GameData, GameObject, GameScene, ImageSettings } from "./game-data.ts";
import type { ObjectType, PropertyIssue } from "./object-type.ts";
import { Camera, Position, Scene, SceneInstance } from "./scene-components.ts";
import type { Entity, World } from "./world.ts";

export { Camera, Position, Scene, SceneInstance, Sprite } from "./scene-components.ts";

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
  /** The random generator's seed: an integer from 0 to 2^32 − 1. */
  readonly seed: number;
  /** ID of the scene to start; the project's start scene by default. */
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
 * a type among `objectTypes`, with valid properties. Each tick runs the event sheet, then
 * the game's own systems, then the systems of each object type, in the order of
 * `objectTypes`.
 */
export function createGame(options: CreateGameOptions): Game {
  const { data } = options;
  const types = typesByName(options.objectTypes);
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
  }
  if (errors.length > 0) {
    throw new GameDataError(`The project cannot start:\n- ${errors.join("\n- ")}`);
  }

  const sceneId = options.sceneId ?? data.manifest.startSceneId;
  const scene = data.scenes.find((candidate) => candidate.definition.id === sceneId);
  if (scene === undefined) {
    throw new GameDataError(`The project has no scene with the ID "${sceneId}"`);
  }
  const typeSystems = options.objectTypes.flatMap(
    (objectType) => objectType.systems?.(byType.get(objectType.type) ?? new Map()) ?? [],
  );
  const events =
    options.events === undefined
      ? []
      : [
          options.events(
            new EventLibrary(data.objects, options.objectTypes, options.providers ?? []),
          ),
        ];
  return new Game({
    seed: options.seed,
    systems: [...events, ...(options.systems ?? []), ...typeSystems],
    setup: (game) => startScene(game.world, data, scene, types, parsed),
  });
}

/** The scene entity last found in each world, checked again on each call. */
const sceneEntities = new WeakMap<World, Entity>();

/**
 * The entity of the running scene, which holds `Scene` and `Camera`. Fast enough to call
 * for every instance in a tick: the entity found is kept while it still has its `Scene`.
 */
export function sceneEntity(world: World): Entity | undefined {
  const known = sceneEntities.get(world);
  if (known !== undefined && world.isAlive(known) && world.has(known, Scene)) return known;
  const found = world.query(Scene)[0];
  if (found === undefined) sceneEntities.delete(world);
  else sceneEntities.set(world, found);
  return found;
}

function typesByName(objectTypes: readonly ObjectType[]): Map<string, ObjectType> {
  const types = new Map<string, ObjectType>();
  for (const objectType of objectTypes) {
    if (types.has(objectType.type)) {
      throw new TypeError(`Two object types are named ${objectType.type}: give each its own name`);
    }
    types.set(objectType.type, objectType);
  }
  return types;
}

function describeIssue(object: GameObject, issue: PropertyIssue): string {
  const path = ["properties", ...issue.path]
    .map((key, index) => (typeof key === "number" ? `[${key}]` : index === 0 ? key : `.${key}`))
    .join("");
  return `The object "${object.name}" (${object.type}): ${path}: ${issue.message}`;
}

/** Creates the scene's entity, then one entity per instance, in the order given. */
function startScene(
  world: World,
  data: GameData,
  scene: GameScene,
  types: ReadonlyMap<string, ObjectType>,
  parsed: ReadonlyMap<string, unknown>,
): void {
  const { definition } = scene;
  const { width, height } = data.manifest.settings;
  const self = world.create();
  world.add(self, Scene, {
    id: definition.id,
    width: definition.width,
    height: definition.height,
    backgroundColor: definition.backgroundColor,
  });
  world.add(self, Camera, { x: width / 2, y: height / 2 });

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
    // Every object was parsed above, and has a type, or createGame threw.
    (types.get(object.type) as ObjectType).create(world, entity, parsed.get(object.id));
  }
}
