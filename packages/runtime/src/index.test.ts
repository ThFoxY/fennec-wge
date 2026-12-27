import { describe, expect, it } from "vitest";
import * as runtime from "./index.ts";

describe("@fennec-wge/runtime public API", () => {
  it("runs a game headless through the package entry point", () => {
    const Counter = runtime.defineComponent<{ value: number }>("counter");
    const options: runtime.GameOptions = {
      seed: 3,
      setup: (game) => game.world.add(game.world.create(), Counter, { value: 0 }),
      systems: [
        {
          name: "count",
          run: (game) => {
            for (const entity of game.world.query(Counter)) {
              const counter = game.world.get(entity, Counter);
              if (counter !== undefined) counter.value += game.random.nextInt(0, 9);
            }
          },
        },
      ],
    };
    const first = runtime.runHeadless({ ...options, ticks: runtime.TICK_RATE });
    expect(first.hash).toBe(runtime.runHeadless({ ...options, ticks: runtime.TICK_RATE }).hash);
    expect(first.game.seconds).toBe(1);
  });

  it("exports exactly its public API, so every change to it shows in review", () => {
    expect(Object.keys(runtime).sort()).toEqual([
      "Camera",
      "EventLibrary",
      "EventSheetError",
      "FixedTimestep",
      "Game",
      "GameDataError",
      "GameVariablesHolder",
      "Keyboard",
      "Label",
      "MAX_CALL_DEPTH",
      "MAX_TICKS_PER_FRAME",
      "Picking",
      "Position",
      "REPLAY_CHECKPOINT_TICKS",
      "Random",
      "ReplayRecorder",
      "SCROLL_KEYS",
      "Scene",
      "SceneInstance",
      "Size",
      "SpatialGrid",
      "Sprite",
      "TICK_RATE",
      "TICK_SECONDS",
      "Variables",
      "World",
      "checkInputEvent",
      "checkObjectProperties",
      "createGame",
      "defineComponent",
      "gameVariablesEntity",
      "hashValue",
      "normalizeCharacter",
      "overlappingPairs",
      "overlaps",
      "rectangleOf",
      "runHeadless",
      "runReplay",
      "sceneEntity",
      "startBrowserHost",
    ]);
  });
});
