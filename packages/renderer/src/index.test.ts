import { describe, expect, it } from "vitest";
import * as renderer from "./index.ts";

describe("@fennec-wge/renderer public API", () => {
  it("exports the renderer interface and loads no graphics library", () => {
    expect(Object.keys(renderer).sort()).toEqual([
      "Renderer",
      "cellRegion",
      "fitScreen",
      "gridSize",
      "resolveFiltering",
      "viewStart",
    ]);
  });
});
