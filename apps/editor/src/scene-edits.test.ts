import { describe, expect, it } from "vitest";
import { memoryStorage } from "./memory-storage.fixture.ts";
import { type OpenProject, openProject, saveProject, undo } from "./open-project.ts";
import { sampleFiles } from "./project-files.fixture.ts";
import {
  addInstance,
  addLayer,
  changeInstances,
  changeLayer,
  moveLayer,
  removeInstances,
  removeLayer,
  setInstanceVariable,
} from "./scene-edits.ts";

const LEVEL = "4hx2k9q7wm3a";
const [BACKGROUND, MAIN, HUD] = ["0b7mz3k1q9xd", "9e2r8w4t6y1u", "m5p0a7s3d9fg"];
const COIN = "c0i5n4k2m8qz";
const PLAYER = "5n6m7b8v9c0x";
const INSTANCES = "scenes/level-1/instances.jsonl";
const SCENE = "scenes/level-1/scene.json";

const open = async (files = sampleFiles() as Map<string, Uint8Array<ArrayBuffer> | string>) => {
  const memory = memoryStorage(files);
  return { ...memory, open: await openProject(memory.storage) };
};
const level = (project: OpenProject) => {
  const scene = project.project?.scenes.find(({ definition }) => definition.id === LEVEL);
  if (scene === undefined) throw new Error("no scene");
  return scene;
};
const layerNames = (project: OpenProject) => level(project).definition.layers.map((l) => l.name);
const lines = (project: OpenProject) =>
  (project.current.files.get(INSTANCES) ?? "").trimEnd().split("\n");

describe("instances", () => {
  it("adds one line for an instance, and saves nothing else", async () => {
    const { open: before, saves } = await open();
    const coin = { objectId: COIN, layerId: MAIN, x: 64, y: 32 };
    const after = addInstance(before, LEVEL, coin, "60coin000000");
    const added = lines(after).filter((line) => !lines(before).includes(line));
    expect(added).toEqual([
      `{"id":"60coin000000","layerId":"${MAIN}","objectId":"${COIN}","x":64,"y":32}`,
    ]);
    expect(lines(after).length).toBe(lines(before).length + 1);
    // Sorted by ID.
    expect(lines(after)).toEqual(lines(after).toSorted());
    expect(after.problems).toEqual([]);
    await saveProject(after);
    expect([...(saves[0]?.write.keys() ?? [])]).toEqual([INSTANCES]);
    expect(saves[0]?.remove).toEqual([]);
  });

  it("moves several instances as one step to undo", async () => {
    const { open: before } = await open();
    const [first, second, third] = level(before).instances;
    const places = new Map([
      [first?.id ?? "", { x: 1, y: 2 }],
      [second?.id ?? "", { x: 3, y: 4 }],
    ]);
    const after = changeInstances(before, LEVEL, places);
    expect(level(after).instances.slice(0, 3)).toMatchObject([
      { x: 1, y: 2 },
      { x: 3, y: 4 },
      third,
    ]);
    expect(undo(after).current.files).toEqual(before.current.files);
  });

  it("leaves no step to undo when nothing changes", async () => {
    const { open: before } = await open();
    const place = level(before).instances[0];
    if (place === undefined) throw new Error("no instance");
    expect(changeInstances(before, LEVEL, new Map([[place.id, place]]))).toBe(before);
    expect(removeInstances(before, LEVEL, new Set(["000000000000"]))).toBe(before);
    expect(changeLayer(before, LEVEL, MAIN, { name: "Main" })).toBe(before);
    expect(moveLayer(before, LEVEL, HUD, 1)).toBe(before);
  });

  it("writes a size and variables on the instance's line only, and takes them out again", async () => {
    const { open: before } = await open();
    const player = (project: OpenProject) => {
      const found = level(project).instances.find(({ id }) => id === PLAYER);
      if (found === undefined) throw new Error("no player");
      return found;
    };
    const size = new Map([[PLAYER, { width: 64, height: 48 }]]);
    const sized = changeInstances(before, LEVEL, size);
    const set = setInstanceVariable(sized, LEVEL, player(sized), "lives", 5);
    const other = lines(before).filter((line) => !line.includes(PLAYER));
    expect(lines(set).filter((line) => !other.includes(line))).toEqual([
      '{"height":48,"id":"5n6m7b8v9c0x","layerId":"9e2r8w4t6y1u","objectId":"p3l9y8e7r2ab","variables":{"lives":5},"width":64,"x":32,"y":200}',
    ]);
    expect(set.problems).toEqual([]);
    const reset = setInstanceVariable(set, LEVEL, player(set), "lives", undefined);
    const none = new Map([[PLAYER, { width: undefined, height: undefined }]]);
    expect(changeInstances(reset, LEVEL, none).current.files).toEqual(before.current.files);
    // A value of another type is an error of the project: the edit is refused.
    expect(() => setInstanceVariable(set, LEVEL, player(set), "lives", "5")).toThrow();
  });

  it("removes instances, down to none", async () => {
    const { open: before } = await open();
    expect(level(removeInstances(before, LEVEL, new Set([PLAYER]))).instances.length).toBe(
      level(before).instances.length - 1,
    );
    const ids = new Set(level(before).instances.map(({ id }) => id));
    const empty = removeInstances(before, LEVEL, ids);
    expect(empty.current.files.get(INSTANCES)).toBe("");
    expect(empty.problems).toEqual([]);
  });

  it("refuses a scene that is gone", async () => {
    const { open: before } = await open();
    expect(() => removeInstances(before, "000000000000", new Set())).toThrow("no longer");
  });
});

describe("layers", () => {
  it("adds, renames, moves and fixes a layer to the screen", async () => {
    const { open: before } = await open();
    const added = addLayer(before, LEVEL, "Front", "front0000000");
    expect(layerNames(added)).toEqual(["Background", "Main", "HUD", "Front"]);
    expect(layerNames(moveLayer(added, LEVEL, "front0000000", -1))).toEqual([
      "Background",
      "Main",
      "Front",
      "HUD",
    ]);
    const changed = changeLayer(before, LEVEL, BACKGROUND, { name: "Sky", followsCamera: false });
    expect(level(changed).definition.layers[0]).toEqual({
      id: BACKGROUND,
      name: "Sky",
      followsCamera: false,
    });
    expect(changed.current.files.get(INSTANCES)).toBe(before.current.files.get(INSTANCES));
  });

  it("removes a layer with its instances, but never the last one", async () => {
    const { open: before } = await open();
    const removed = removeLayer(before, LEVEL, MAIN);
    expect(layerNames(removed)).toEqual(["Background", "HUD"]);
    expect(level(removed).instances.some(({ layerId }) => layerId === MAIN)).toBe(false);
    expect(removed.problems).toEqual([]);
    expect(undo(removed).current.files).toEqual(before.current.files);
    const one = removeLayer(removed, LEVEL, HUD);
    expect(removeLayer(one, LEVEL, BACKGROUND)).toBe(one);
  });

  it("refuses a name the format refuses, and changes nothing", async () => {
    const { open: before } = await open();
    expect(() => changeLayer(before, LEVEL, MAIN, { name: "HUD" })).toThrow(/already has a layer/);
    expect(() => addLayer(before, LEVEL, " ")).toThrow(/name/);
  });
});

describe("a project that is not in canonical form", () => {
  it("gets it with the first edit, even when the scene is in another folder", async () => {
    const files = new Map<string, Uint8Array<ArrayBuffer> | string>();
    for (const [path, bytes] of sampleFiles()) {
      files.set(
        path.replace("scenes/level-1/level-1", "scenes/old/old").replace("level-1", "old"),
        bytes,
      );
    }
    const { open: before, saves } = await open(files);
    expect(before.problems.map(({ code }) => code)).toContain("file-name-mismatch");
    const after = addLayer(before, LEVEL, "Front");
    expect(after.problems).toEqual([]);
    expect(layerNames(after)).toContain("Front");
    await saveProject(after);
    expect(saves[0]?.write.has(SCENE)).toBe(true);
    expect(saves[0]?.remove).toContain("scenes/old/scene.json");
  });

  it("cannot be edited while it has errors", async () => {
    const files = new Map<string, Uint8Array<ArrayBuffer> | string>(sampleFiles());
    files.set("objects/coin.object.json", "{ oops }");
    const { open: before } = await open(files);
    expect(() => addLayer(before, LEVEL, "Front")).toThrow();
  });
});
