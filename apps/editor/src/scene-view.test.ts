import { describe, expect, it } from "vitest";
import { memoryStorage } from "./memory-storage.fixture.ts";
import { openProject } from "./open-project.ts";
import {
  checkImagePixels,
  fitView,
  instanceAt,
  type Look,
  objectLooks,
  placeInstances,
  resized,
  sceneFrame,
  snap,
  toScene,
  zoomAt,
} from "./scene-view.ts";

const measure = (text: string, size: number) => ({ width: text.length * size, height: size });

async function sample() {
  const { project } = await openProject(memoryStorage().storage);
  const scene = project?.scenes.find(({ definition }) => definition.name === "Level 1");
  if (project === undefined || scene === undefined) throw new Error("no sample scene");
  const looks = objectLooks(project, measure);
  const look = (name: string) => looks.get(project.objects.find((o) => o.name === name)?.id ?? "");
  return { project, scene, looks, look };
}

describe("checkImagePixels", () => {
  it("refuses images too large together, or whose size is not known", async () => {
    const { project } = await sample();
    const [image] = project.images;
    if (image === undefined) throw new Error("no image");
    const large = { ...image, width: 8000, height: 8000 };
    expect(() => checkImagePixels(project.images)).not.toThrow();
    expect(() => checkImagePixels([large])).not.toThrow();
    expect(() => checkImagePixels([large, large])).toThrow("more than 100 million pixels");
    const { path, settings } = image;
    expect(() => checkImagePixels([{ path, settings }])).toThrow("is not known");
  });
});

describe("objectLooks", () => {
  it("shows an object as its plugin starts it, and a box for an unknown plugin", async () => {
    const { look } = await sample();
    expect(look("Player")).toMatchObject({ kind: "sprite", image: "assets/sprites/fennec.png" });
    expect(look("Player")?.width).toBeGreaterThan(0);
    expect(look("ScoreDisplay")).toEqual({ kind: "unknown", width: 32, height: 32 });
  });

  it("measures texts, and keeps an empty one large enough to select", async () => {
    const { project } = await sample();
    const [object] = project.objects;
    if (object === undefined) throw new Error("no object");
    const text = (properties: Record<string, string>) =>
      objectLooks(
        { ...project, objects: [{ ...object, type: "fennec.text", properties }] },
        measure,
      );
    expect([...text({ text: "Hello" }).values()]).toMatchObject([
      { kind: "label", text: "Hello", width: 80, height: 16 },
    ]);
    expect([...text({}).values()]).toMatchObject([{ width: 8, height: 16 }]);
  });
});

describe("views", () => {
  it("shows the whole scene in the center", () => {
    const view = fitView({ width: 200, height: 50 }, { width: 400, height: 400 });
    expect(view.zoom).toBeCloseTo(1.9);
    const corner = toScene(view, { x: 200, y: 200 });
    expect(corner.x).toBeCloseTo(100);
    expect(corner.y).toBeCloseTo(25);
  });

  it("zooms around the pointer, within limits", () => {
    const at = { x: 30, y: 40 };
    const view = { x: 10, y: 20, zoom: 2 };
    const closer = zoomAt(view, at, 2);
    expect(closer.zoom).toBe(4);
    expect(toScene(closer, at)).toEqual(toScene(view, at));
    expect(zoomAt(view, at, 1e9).zoom).toBe(8);
    expect(zoomAt(view, at, 0).zoom).toBeGreaterThan(0);
  });

  it("snaps to the grid, without -0", () => {
    expect(snap(23.6, 1)).toBe(24);
    expect(snap(23, 16)).toBe(16);
    expect(Object.is(snap(-0.2, 1), 0)).toBe(true);
  });
});

describe("placed instances", () => {
  const look = (width: number): Look => ({ kind: "unknown", width, height: 10 });

  it("draws layers from back to front, with the instances being dragged", async () => {
    const { scene } = await sample();
    const layers = [
      { id: "back", name: "Back", followsCamera: true },
      { id: "front", name: "Front", followsCamera: true },
    ];
    const at = (id: string, layerId: string, x: number) => ({
      id,
      objectId: "o",
      layerId,
      x,
      y: 0,
    });
    const small = {
      definition: { ...scene.definition, layers },
      instances: [at("a", "front", 0), at("b", "back", 5), at("c", "back", 0)],
    };
    const looks = new Map([["o", look(10)]]);
    const placed = placeInstances(small, looks, new Map([["b", { x: 50, y: 0 }]]));
    expect(placed.map(({ instance }) => instance.id)).toEqual(["b", "c", "a"]);
    expect(placed[0]?.at.x).toBe(50);
    // Only the layer asked for, front instance first, right and bottom edges left out.
    expect(instanceAt(placed, "back", { x: 5, y: 5 })?.instance.id).toBe("c");
    expect(instanceAt(placed, "back", { x: 10, y: 5 })).toBeUndefined();
    expect(instanceAt(placeInstances(small, looks), "back", { x: 6, y: 5 })?.instance.id).toBe("c");
  });

  it("keeps the edge opposite to the one dragged, and lands on the grid", () => {
    const from = { x: 10, y: 20, width: 32, height: 16 };
    expect(resized(from, { x: 1, y: 1 }, { x: 20, y: 2 }, 16)).toEqual({
      x: 10,
      y: 20,
      width: 54,
      height: 12,
    });
    expect(resized(from, { x: -1, y: 0 }, { x: -9, y: 50 }, 1)).toEqual({
      ...from,
      x: 1,
      width: 41,
    });
    // Never past the opposite edge, and whole even from a place that is not.
    expect(resized(from, { x: -1, y: -1 }, { x: 99, y: 99 }, 1)).toEqual({
      x: 41,
      y: 35,
      width: 1,
      height: 1,
    });
    expect(resized({ ...from, x: 0.5 }, { x: 1, y: 0 }, { x: 3, y: 0 }, 1).width).toBe(36);
  });

  it("shows an instance with its own size, which a text ignores", async () => {
    const { scene, looks, look } = await sample();
    const [first] = scene.instances;
    const text = {
      kind: "label",
      text: "A",
      size: 8,
      color: "#000000",
      width: 8,
      height: 8,
    } as const;
    if (first === undefined) throw new Error("no instance");
    const own = { ...scene, instances: [{ ...first, width: 100, height: 50 }] };
    const [ground] = placeInstances(own, looks);
    expect(ground?.at).toMatchObject({ width: 100, height: 50 });
    expect(
      sceneFrame(own, placeInstances(own, looks), { x: 0, y: 0, zoom: 1 }).items,
    ).toMatchObject([{ size: { width: 100, height: 50, repeat: true } }]);
    expect(look("Player")).toMatchObject({ resize: "stretch" });
    const [label] = placeInstances(own, new Map([[first.objectId, text]]));
    expect(label?.at).toMatchObject({ width: 8, height: 8 });
  });

  it("gives the renderer each picture where the view shows it", async () => {
    const { scene, looks } = await sample();
    const placed = placeInstances(scene, looks);
    const frame = sceneFrame(scene, placed, { x: 10, y: 20, zoom: 3 });
    expect(frame.background).toBe("#87ceeb");
    const sprites = placed.filter(({ look: shown }) => shown.kind === "sprite");
    expect(frame.items.length).toBe(sprites.length);
    const [first] = sprites;
    expect(frame.items[0]).toMatchObject({
      kind: "sprite",
      x: (first?.at.x ?? 0) - 10,
      y: (first?.at.y ?? 0) - 20,
    });
  });
});
