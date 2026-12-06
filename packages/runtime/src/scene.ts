/**
 * Starts a game from its project data: checks every object with its plugin, then creates
 * the start scene and its instances (docs/adr/0046, docs/adr/0050).
 */
import { Game, type System } from "./game.ts";
import type { GameData, GameObject, GameScene, ImageSettings } from "./game-data.ts";
import type { ObjectType, PropertyIssue } from "./object-type.ts";
import { defineComponent, type Entity, type World } from "./world.ts";

/** Where an instance is, in scene pixels: the top-left corner of its sprite. */
export const Position = defineComponent<{ x: number; y: number }>("fennec.position");

/**
 * An image drawn at the entity's `Position`, on the layer of its `SceneInstance`. Object
 * types set it as game state; renderers only read it (docs/adr/0046).
 */
export const Sprite = defineComponent<{
  /** Path of the image, such as `assets/sprites/hero.png`. */
  image: string;
  /** Cell of the image's grid, from 0; null for a plain image, drawn whole. */
  cell: number | null;
  /** Mirrors the image left to right, in place. */
  flipX: boolean;
}>("fennec.sprite");

/** What an entity was placed in the scene as: its instance, object and layer. */
export const SceneInstance = defineComponent<{
  /** ID of the instance in the scene file. */
  id: string;
  /** ID of its object. */
  objectId: string;
  /** Index of its layer, from 0 at the back. */
  layer: number;
}>("fennec.scene-instance");

/** The running scene, on its own entity, created first. */
export const Scene = defineComponent<{
  id: string;
  width: number;
  height: number;
  /** `#rrggbb`. */
  backgroundColor: string;
}>("fennec.scene");

/**
 * The camera, on the scene's entity: the scene point at the center of the screen. The
 * renderer keeps the screen inside the scene.
 */
export const Camera = defineComponent<{ x: number; y: number }>("fennec.camera");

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
  /** The game's own systems. They run each tick before the object types' systems. */
  readonly systems?: readonly System[];
}

/**
 * Creates a game that starts in a scene of a project. Every object of the project must have
 * a type among `objectTypes`, with valid properties. Each tick runs the game's own systems,
 * then the systems of each object type, in the order of `objectTypes`.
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
  return new Game({
    seed: options.seed,
    systems: [...(options.systems ?? []), ...typeSystems],
    setup: (game) => startScene(game.world, data, scene, types, parsed),
  });
}

/** The entity of the running scene, which holds `Scene` and `Camera`. */
export function sceneEntity(world: World): Entity | undefined {
  return world.query(Scene)[0];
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
