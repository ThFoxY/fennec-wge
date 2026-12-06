import { describe, expect, it } from "vitest";
import * as plugins from "./index.ts";

describe("@fennec-wge/plugins-core public API", () => {
  it("exports the built-in object types", () => {
    expect(Object.keys(plugins).sort()).toEqual([
      "ActiveObject",
      "Animation",
      "BackdropObject",
      "CORE_OBJECT_TYPES",
      "MAX_ANIMATION_FPS",
      "playAnimation",
    ]);
    expect(plugins.CORE_OBJECT_TYPES.map((objectType) => objectType.type)).toEqual([
      "fennec.backdrop",
      "fennec.active",
    ]);
  });
});
