import { describe, expect, it } from "vitest";
import { memoryStorage } from "./memory-storage.fixture.ts";
import { openProject } from "./open-project.ts";
import { fixToView, pictureView } from "./project-picture.ts";
import { objectLooks, placeInstances } from "./scene-view.ts";

describe("pictureView", () => {
  const screen = { width: 640, height: 360 };
  it.each([
    ["as large as the screen", { width: 640, height: 360 }, { x: 0, y: 0, zoom: 1 }],
    ["larger", { width: 2000, height: 1000 }, { x: 0, y: 640, zoom: 1 }],
    ["too narrow for the screen", { width: 320, height: 720 }, { x: 0, y: 540, zoom: 2 }],
  ])("shows the bottom left of a scene %s", (_case, scene, view) => {
    expect(pictureView(scene, screen)).toEqual(view);
  });
});

describe("fixToView", () => {
  it("keeps on the picture the layers fixed to the screen, and no other", async () => {
    const { project } = await openProject(memoryStorage().storage);
    const scene = project?.scenes[0];
    if (project === undefined || scene === undefined) throw new Error("no sample scene");
    const [front, ...layers] = scene.definition.layers;
    if (front === undefined) throw new Error("no layer");
    const fixed = {
      ...scene,
      definition: {
        ...scene.definition,
        layers: [
          { ...front, followsCamera: false },
          ...layers.map((layer) => ({ ...layer, followsCamera: true })),
        ],
      },
    };
    const placed = placeInstances(
      fixed,
      objectLooks(project, () => ({ width: 1, height: 1 })),
    );
    const shown = fixToView(fixed, placed, { x: 10, y: 20, zoom: 2 });
    expect(placed.length).toBeGreaterThan(0);
    for (const [index, { instance, at }] of placed.entries()) {
      const moved = instance.layerId === front.id ? { ...at, x: at.x + 10, y: at.y + 20 } : at;
      expect(shown[index]?.at).toEqual(moved);
    }
  });
});
