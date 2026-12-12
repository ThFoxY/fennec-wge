/**
 * The `Scene` conditions (docs/adr/0055).
 */
import type { EventProvider } from "@fennec-wge/runtime";

/** The running scene. */
export const SCENE_EVENTS: EventProvider = {
  name: "Scene",
  description: "The running scene.",
  conditions: {
    justStarted: {
      description: "Is this the scene's first tick?",
      parameters: [],
      test: (game) => game.tick === 0,
    },
  },
};
