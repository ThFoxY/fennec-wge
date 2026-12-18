import { describe, expect, it } from "vitest";
import * as plugins from "./index.ts";

describe("@fennec-wge/plugins-core public API", () => {
  it("exports the built-in object and behavior types", () => {
    expect(Object.keys(plugins).sort()).toEqual([
      "ActiveObject",
      "Animation",
      "BackdropObject",
      "COMPARISONS",
      "CORE_BEHAVIOR_TYPES",
      "CORE_EVENT_PROVIDERS",
      "CORE_OBJECT_TYPES",
      "CounterObject",
      "CounterValue",
      "EightDirectionBehavior",
      "EightDirectionState",
      "INSTANCE_ACTIONS",
      "KEYBOARD_EVENTS",
      "MAX_ANIMATION_FPS",
      "MAX_FONT_SIZE",
      "MAX_TEXT_LENGTH",
      "POSITION_ACTIONS",
      "POSITION_CONDITIONS",
      "POSITION_VALUES",
      "PlatformBehavior",
      "PlatformState",
      "SCENE_EVENTS",
      "Solid",
      "SolidBehavior",
      "TextObject",
      "playAnimation",
    ]);
    expect(plugins.CORE_OBJECT_TYPES.map((objectType) => objectType.type)).toEqual([
      "fennec.backdrop",
      "fennec.active",
      "fennec.text",
      "fennec.counter",
    ]);
    expect(plugins.CORE_BEHAVIOR_TYPES.map((behaviorType) => behaviorType.type)).toEqual([
      "fennec.solid",
      "fennec.eight-direction",
      "fennec.platform",
    ]);
  });
});
