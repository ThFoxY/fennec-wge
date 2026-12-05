import type { GenericSchema } from "valibot";
import { describe, expect, it } from "vitest";
import { parseJson } from "./json-parser.ts";
import {
  InstanceSchema,
  ObjectDefinitionSchema,
  ProjectManifestSchema,
  SceneDefinitionSchema,
} from "./schemas.ts";
import { describePath, validateValue } from "./validate.ts";

const MANIFEST = {
  formatVersion: 1,
  name: "My Game",
  startSceneId: "s00000000001",
  settings: { width: 480, height: 270, textureFiltering: "pixel" },
};

const OBJECT = {
  id: "o00000000001",
  name: "Player",
  folder: "Characters",
  type: "fennec.active",
  properties: { speed: 120, frames: ["a", "b"], meta: { solid: true, tint: null } },
};

const SCENE = {
  id: "s00000000001",
  name: "Level 1",
  folder: "",
  width: 1920,
  height: 1080,
  backgroundColor: "#1a2b3c",
  layers: [
    { id: "l00000000001", name: "Background" },
    { id: "l00000000002", name: "Main" },
  ],
};

const INSTANCE = {
  id: "i00000000001",
  objectId: OBJECT.id,
  layerId: "l00000000002",
  x: 64,
  y: -12.5,
};

/** Validates a value given as JSON text, and returns the problem messages with positions. */
function problemsOf(schema: GenericSchema<unknown, unknown>, text: string): string[] {
  const { value, positions } = parseJson(text);
  const result = validateValue(schema, value, "file.json", positions);
  if (result.success) return [];
  return result.problems.map((problem) => {
    expect(problem.code).toBe("invalid-value");
    expect(problem.file).toBe("file.json");
    return `${problem.line ?? "-"}:${problem.column ?? "-"} ${problem.message}`;
  });
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

describe("valid files", () => {
  it.each<[string, GenericSchema<unknown, unknown>, unknown]>([
    ["manifest", ProjectManifestSchema, MANIFEST],
    ["object", ObjectDefinitionSchema, OBJECT],
    ["scene", SceneDefinitionSchema, SCENE],
    ["instance", InstanceSchema, INSTANCE],
  ])("accepts a valid %s", (_, schema, value) => {
    const result = validateValue(schema, value, "file.json", new Map());
    expect(result).toEqual({ success: true, output: value });
  });

  it("accepts an object with no properties", () => {
    expect(problemsOf(ObjectDefinitionSchema, json({ ...OBJECT, properties: {} }))).toEqual([]);
  });
});

describe("ProjectManifestSchema", () => {
  it.each([
    [{ ...MANIFEST, formatVersion: 0 }, /formatVersion: Invalid value: Expected >=1/],
    [{ ...MANIFEST, name: "" }, /name: The name must not be empty/],
    [{ ...MANIFEST, startSceneId: "S1" }, /startSceneId: Expected an ID/],
    [
      { ...MANIFEST, settings: { ...MANIFEST.settings, width: 0 } },
      /settings\.width: Expected a size of at least 1/,
    ],
    [{ ...MANIFEST, settings: { ...MANIFEST.settings, height: 16_385 } }, /at most 16384/],
    [{ ...MANIFEST, settings: { ...MANIFEST.settings, height: 1.5 } }, /whole number/],
    [
      { ...MANIFEST, settings: { ...MANIFEST.settings, textureFiltering: "nearest" } },
      /one of: smooth, pixel/,
    ],
  ])("rejects %j", (value, message) => {
    const problems = problemsOf(ProjectManifestSchema, json(value));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(message);
  });

  it("reports one problem per wrong value", () => {
    const settings = { ...MANIFEST.settings, width: 0.5 };
    expect(problemsOf(ProjectManifestSchema, json({ ...MANIFEST, settings }))).toEqual([
      "6:14 settings.width: Expected a whole number",
    ]);
  });

  it("reports unknown and missing keys clearly, at their line", () => {
    const { name: _, ...withoutName } = MANIFEST;
    const problems = problemsOf(ProjectManifestSchema, json({ ...withoutName, author: "x" }));
    expect(problems).toEqual([
      '1:1 Missing key "name"',
      '9:13 Unknown key "author". Remove it or fix its spelling',
    ]);
  });

  it("rejects a document that is not an object", () => {
    expect(problemsOf(ProjectManifestSchema, "[]")).toEqual(["1:1 Expected a JSON object { … }"]);
  });
});

describe("ObjectDefinitionSchema", () => {
  it.each([
    [{ ...OBJECT, name: "プレイヤー" }, /name: The name must contain at least one Latin letter/],
    [{ ...OBJECT, name: "Pla\tyer" }, /control characters/],
    [{ ...OBJECT, folder: "/Characters" }, /folder: The folder must not start or end with "\/"/],
    [{ ...OBJECT, type: "Active" }, /type: Expected a plugin type/],
    [{ ...OBJECT, type: "fennec" }, /type: Expected a plugin type/],
    [{ ...OBJECT, properties: [] }, /properties: Expected a JSON object/],
  ])("rejects %j", (value, message) => {
    const problems = problemsOf(ObjectDefinitionSchema, json(value));
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join("\n")).toMatch(message);
  });

  it("keeps keys such as constructor and __proto__ in properties, at any depth", () => {
    const text =
      '{"id": "o00000000001", "name": "Player", "folder": "", "type": "fennec.active", ' +
      '"properties": {"constructor": 1, "prototype": [2], "__proto__": {"__proto__": 3, "constructor": {}}}}';
    const { value, positions } = parseJson(text);
    const result = validateValue(ObjectDefinitionSchema, value, "file.json", positions);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const properties = result.output.properties;
    expect(Object.keys(properties)).toEqual(["constructor", "prototype", "__proto__"]);
    const nested = Object.getOwnPropertyDescriptor(properties, "__proto__")?.value as object;
    expect(Object.keys(nested)).toEqual(["__proto__", "constructor"]);
  });

  it.each([
    [{ a: Number.NaN }],
    [{ a: [1, undefined] }],
    [{ a: new Date(0) }],
    [{ a: { b: () => 1 } }],
  ])("rejects properties that are not plain JSON: %o", (properties) => {
    const result = validateValue(
      ObjectDefinitionSchema,
      { ...OBJECT, properties },
      "file.json",
      new Map(),
    );
    expect(result.success).toBe(false);
  });

  it("accepts any JSON value in properties", () => {
    const properties = { a: [1, [true, null], { b: "c" }], d: -0.5 };
    expect(problemsOf(ObjectDefinitionSchema, json({ ...OBJECT, properties }))).toEqual([]);
  });
});

describe("SceneDefinitionSchema", () => {
  it.each([
    [{ ...SCENE, backgroundColor: "#1A2B3C" }, /backgroundColor: Expected a color/],
    [{ ...SCENE, backgroundColor: "red" }, /Expected a color/],
    [{ ...SCENE, width: -1 }, /width: Expected a size of at least 1/],
    [{ ...SCENE, height: 1_000_001 }, /height: Expected a size of at most 1000000/],
    [{ ...SCENE, layers: [] }, /layers: A scene needs at least one layer/],
    [
      { ...SCENE, layers: [{ id: "l00000000001", name: " Main" }] },
      /layers\[0\]\.name: The name must not start/,
    ],
    [{ ...SCENE, layers: [{ id: "l00000000001" }] }, /layers\[0\]: Missing key "name"/],
  ])("rejects %j", (value, message) => {
    const problems = problemsOf(SceneDefinitionSchema, json(value));
    expect(problems.join("\n")).toMatch(message);
  });

  it("points at the line of the wrong value", () => {
    const text = json({ ...SCENE, layers: [SCENE.layers[0], { id: "bad", name: "Main" }] });
    expect(problemsOf(SceneDefinitionSchema, text)).toEqual([
      "14:13 layers[1].id: Expected an ID: 12 characters from 0-9 and a-z",
    ]);
  });
});

describe("InstanceSchema", () => {
  it.each([
    [{ ...INSTANCE, x: "1" }, /x: Invalid type: Expected number/],
    [{ ...INSTANCE, objectId: "" }, /objectId: Expected an ID/],
    [{ ...INSTANCE, z: 1 }, /^1:\d+ Unknown key "z"/],
  ])("rejects %j", (value, message) => {
    expect(problemsOf(InstanceSchema, JSON.stringify(value)).join("\n")).toMatch(message);
  });
});

describe("describePath", () => {
  it("writes property, index and quoted keys", () => {
    expect(describePath(["layers", 0, "name"])).toBe("layers[0].name");
    expect(describePath(["properties", "max speed", "$x"])).toBe('properties["max speed"].$x');
    expect(describePath([0])).toBe("[0]");
  });
});
