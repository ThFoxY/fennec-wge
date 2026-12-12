/**
 * The demo's game: the desert scene, run by its event sheet, scenes/desert/desert.events.
 * The fennec walks with the arrow keys or with W, A, S and D found by position, and the
 * camera follows it. The sheet is compiled by event-sheets-plugin.ts.
 */
import { CORE_EVENT_PROVIDERS, CORE_OBJECT_TYPES } from "@fennec-wge/plugins-core";
import { createGame, type EventSystemFactory, type Game, type GameData } from "@fennec-wge/runtime";

/** Creates the demo game from its project and its compiled event sheet. */
export function createDesertGame(data: GameData, events: EventSystemFactory, seed = 1): Game {
  return createGame({
    data,
    objectTypes: CORE_OBJECT_TYPES,
    providers: CORE_EVENT_PROVIDERS,
    seed,
    events,
  });
}
