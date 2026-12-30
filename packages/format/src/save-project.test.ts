import { describe, expect, it } from "vitest";
import { type Project, SaveProjectError, saveProject, sortById } from "./save-project.ts";

const PROJECT: Project = {
  manifest: {
    formatVersion: 1,
    id: "p00000000001",
    slug: "tiny",
    name: "Tiny",
    author: "",
    description: "",
    version: "0.1.0",
    copyright: "",
    gameType: "empty",
    multiplayer: false,
    settings: { width: 320, height: 180, textureFiltering: "smooth" },
    variables: {},
  },
  objects: [
    {
      id: "o00000000002",
      name: "Wall",
      folder: "",
      type: "fennec.backdrop",
      properties: {},
      variables: {},
      behaviors: [{ name: "Solid", type: "fennec.solid", properties: {} }],
    },
    {
      id: "o00000000001",
      name: "Hero",
      folder: "",
      type: "fennec.active",
      properties: { speed: -0 },
      variables: { lives: 3 },
      behaviors: [],
    },
  ],
  scenes: [
    {
      definition: {
        id: "s00000000001",
        name: "Main Menu",
        style: "2d",
        order: 1,
        width: 320,
        height: 180,
        backgroundColor: "#000000",
        layers: [{ id: "l00000000001", name: "Main", followsCamera: true }],
        variables: {},
      },
      instances: [
        { id: "i00000000002", objectId: "o00000000001", layerId: "l00000000001", x: 1.5, y: 0 },
        { id: "i00000000001", objectId: "o00000000002", layerId: "l00000000001", x: 0, y: 0 },
      ],
    },
  ],
  images: [
    { path: "assets/hero.png", settings: { filtering: "project", grid: null } },
    {
      path: "assets/tiles/ground.PNG",
      settings: {
        filtering: "pixel",
        grid: {
          cellWidth: 16,
          cellHeight: 16,
          columns: 4,
          rows: 2,
          offsetX: 0,
          offsetY: 0,
          spacingX: 1,
          spacingY: 1,
        },
      },
    },
  ],
};

describe("saveProject", () => {
  it("writes every file at the path given by names", () => {
    expect([...saveProject(PROJECT).keys()].sort()).toEqual([
      ".gitattributes",
      ".gitignore",
      "assets/hero.png.json",
      "assets/tiles/ground.PNG.json",
      "fennec.json",
      "objects/hero.object.json",
      "objects/wall.object.json",
      "scenes/main-menu/instances.jsonl",
      "scenes/main-menu/scene.json",
    ]);
  });

  it("writes canonical JSON and instances sorted by ID", () => {
    const files = saveProject(PROJECT);
    expect(files.get("objects/hero.object.json")).toBe(
      '{\n  "behaviors": [],\n  "folder": "",\n  "id": "o00000000001",\n  "name": "Hero",\n  "properties": {\n    "speed": 0\n  },\n  "type": "fennec.active",\n  "variables": {\n    "lives": 3\n  }\n}\n',
    );
    expect(files.get("scenes/main-menu/instances.jsonl")).toBe(
      '{"id":"i00000000001","layerId":"l00000000001","objectId":"o00000000002","x":0,"y":0}\n' +
        '{"id":"i00000000002","layerId":"l00000000001","objectId":"o00000000001","x":1.5,"y":0}\n',
    );
  });

  it("writes the settings of each image next to it, never the image", () => {
    const files = saveProject(PROJECT);
    expect(files.get("assets/hero.png.json")).toBe(
      '{\n  "filtering": "project",\n  "grid": null\n}\n',
    );
    expect(files.get("assets/tiles/ground.PNG.json")).toContain('"spacingX": 1,');
    expect(files.has("assets/hero.png")).toBe(false);
  });

  it("writes the event sheet only when the scene has one", () => {
    const [scene] = PROJECT.scenes;
    if (scene === undefined) throw new Error("The test project needs a scene");
    const withEvents = { ...PROJECT, scenes: [{ ...scene, events: "events\r\n" }] };
    expect(saveProject(withEvents).get("scenes/main-menu/main-menu.events")).toBe("events\r\n");
  });

  it("keeps the user's lines in generated Git files", () => {
    const files = saveProject(PROJECT, new Map([[".gitignore", "build/\n"]]));
    expect(files.get(".gitignore")).toMatch(/^build\/\n\n# >>> fennec/);
  });

  it("refuses two entities that would share a file", () => {
    const twin = {
      ...PROJECT.objects[0],
      id: "o00000000003",
      name: "WALL",
    } as Project["objects"][number];
    expect(() => saveProject({ ...PROJECT, objects: [...PROJECT.objects, twin] })).toThrow(
      SaveProjectError,
    );
    expect(() => saveProject({ ...PROJECT, objects: [...PROJECT.objects, twin] })).toThrow(
      'Object "WALL" would be saved to objects/wall.object.json, which is already used',
    );
  });

  it("never changes the project", () => {
    const before = JSON.stringify(PROJECT);
    saveProject(PROJECT);
    expect(JSON.stringify(PROJECT)).toBe(before);
  });
});

describe("sortById", () => {
  it("sorts by UTF-16 code units without changing the input", () => {
    const input = [{ id: "b" }, { id: "a" }, { id: "B" }, { id: "a" }];
    expect(sortById(input).map((entity) => entity.id)).toEqual(["B", "a", "a", "b"]);
    expect(input[0]?.id).toBe("b");
  });
});
