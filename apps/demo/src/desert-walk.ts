/**
 * The demo's game logic: the fennec walks around the desert, and the camera follows it.
 * Keys are read by position, so W, A, S and D are Z, Q, S and D on an AZERTY keyboard.
 */
import { CORE_OBJECT_TYPES, playAnimation } from "@fennec-wge/plugins-core";
import {
  Camera,
  createGame,
  type Game,
  type GameData,
  Position,
  Scene,
  SceneInstance,
  Sprite,
  type System,
  sceneEntity,
  TICK_SECONDS,
} from "@fennec-wge/runtime";

/** How fast the fennec walks, in pixels per second. */
export const WALK_SPEED = 90;

/** Size of the fennec's image, in pixels. */
const FENNEC_SIZE = 16;

/** Creates the demo game: the desert scene, with the fennec walking. */
export function createDesertGame(data: GameData, seed = 1): Game {
  const fennec = data.objects.find((object) => object.name === "Fennec");
  if (fennec === undefined) throw new Error('The demo project needs an object named "Fennec"');
  return createGame({
    data,
    objectTypes: CORE_OBJECT_TYPES,
    seed,
    systems: [walkSystem(fennec.id)],
  });
}

/** Moves the instances of the fennec object with the arrow keys or W, A, S and D. */
export function walkSystem(fennecObjectId: string): System {
  return {
    name: "demo.walk",
    run: ({ world, keyboard }) => {
      const held = (...codes: string[]) => codes.some((code) => keyboard.isPositionDown(code));
      const dx = Number(held("ArrowRight", "KeyD")) - Number(held("ArrowLeft", "KeyA"));
      const dy = Number(held("ArrowDown", "KeyS")) - Number(held("ArrowUp", "KeyW"));
      // The same speed in every direction, without Math.hypot, whose result may vary.
      const step = WALK_SPEED * TICK_SECONDS * (dx !== 0 && dy !== 0 ? Math.SQRT1_2 : 1);
      const self = sceneEntity(world);
      const scene = self === undefined ? undefined : world.get(self, Scene);
      const camera = self === undefined ? undefined : world.get(self, Camera);
      for (const entity of world.query(SceneInstance, Position, Sprite)) {
        if (world.get(entity, SceneInstance)?.objectId !== fennecObjectId) continue;
        const position = world.get(entity, Position) as { x: number; y: number };
        const sprite = world.get(entity, Sprite) as { flipX: boolean };
        const width = (scene?.width ?? Number.POSITIVE_INFINITY) - FENNEC_SIZE;
        const height = (scene?.height ?? Number.POSITIVE_INFINITY) - FENNEC_SIZE;
        position.x = Math.min(Math.max(position.x + dx * step, 0), width);
        position.y = Math.min(Math.max(position.y + dy * step, 0), height);
        if (dx !== 0) sprite.flipX = dx < 0;
        playAnimation(world, entity, dx !== 0 || dy !== 0 ? "run" : "idle");
        if (camera !== undefined) {
          camera.x = position.x + FENNEC_SIZE / 2;
          camera.y = position.y + FENNEC_SIZE / 2;
        }
      }
    },
  };
}
