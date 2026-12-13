/**
 * Finds the entities a running scene creates for itself: the scene's, and the one that
 * holds the game's variables.
 */
import { GameVariablesHolder, Scene } from "./scene-components.ts";
import type { Entity, World } from "./world.ts";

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

/** The entity last found holding the game's variables, in each world. */
const gameEntities = new WeakMap<World, Entity>();

/** The entity that holds the game's variables, found like `sceneEntity`. */
export function gameVariablesEntity(world: World): Entity | undefined {
  const known = gameEntities.get(world);
  if (known !== undefined && world.isAlive(known) && world.has(known, GameVariablesHolder)) {
    return known;
  }
  const found = world.query(GameVariablesHolder)[0];
  if (found === undefined) gameEntities.delete(world);
  else gameEntities.set(world, found);
  return found;
}
