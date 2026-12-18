/**
 * The demo's game: one scene of the demo project, run by its event sheet, which
 * event-sheets-plugin.ts compiles. In the desert, the fennec walks with its 8-direction
 * behavior; in the cliffs, the climber runs and jumps with its platform behavior. The
 * camera follows them.
 */
import {
  CORE_BEHAVIOR_TYPES,
  CORE_EVENT_PROVIDERS,
  CORE_OBJECT_TYPES,
} from "@fennec-wge/plugins-core";
import { createGame, type EventSystemFactory, type Game, type GameData } from "@fennec-wge/runtime";

/** Creates a demo game from its project and the compiled event sheet of its scene. */
export function createDemoGame(
  data: GameData,
  events: EventSystemFactory,
  options: { readonly sceneId?: string; readonly seed?: number } = {},
): Game {
  return createGame({
    data,
    objectTypes: CORE_OBJECT_TYPES,
    behaviorTypes: CORE_BEHAVIOR_TYPES,
    providers: CORE_EVENT_PROVIDERS,
    seed: options.seed ?? 1,
    ...(options.sceneId === undefined ? {} : { sceneId: options.sceneId }),
    events,
  });
}
