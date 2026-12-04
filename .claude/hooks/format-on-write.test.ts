import { describe, expect, it } from "vitest";
import { shouldFormat } from "./format-on-write.ts";

describe("format-on-write hook", () => {
  it.each(["packages/runtime/src/loop.ts", "biome.json", "apps/editor/src/App.tsx", "x.mjs"])(
    "formats %s",
    (path) => {
      expect(shouldFormat(path)).toBe(true);
    },
  );

  it.each([
    "README.md",
    "scenes/level-1/level-1.events",
    "packages/format/dist/index.js",
    "node_modules/x/index.ts",
  ])("skips %s", (path) => {
    expect(shouldFormat(path)).toBe(false);
  });
});
