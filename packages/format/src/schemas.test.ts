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
  id: "p00000000001",
  slug: "my-game",
  name: "My Game",
  author: "",
  description: "A game about games",
  version: "0.1.0",
  copyright: "",
  gameType: "platformer",
  multiplayer: false,
  settings: { width: 480, height: 270, textureFiltering: "pixel" },
  variables: { highScore: 0 },
};

const OBJECT = {
  id: "o00000000001",
  name: "Player",
  folder: "Characters",
  type: "fennec.active",
  properties: { speed: 120, frames: ["a", "b"], meta: { solid: true, tint: null } },
  variables: { lives: 3, title: "Hero", hasKey: false },
  behaviors: [
    { name: "Platform", type: "fennec.platform", properties: { gravity: 900 } },
    { name: "Wobble2", type: "community.wobble", properties: {} },
  ],
};

const SCENE = {
  id: "s00000000001",
  name: "Level 1",
  style: "2d",
  order: 1.5,
  width: 1920,
  height: 1080,
  backgroundColor: "#1a2b3c",
  layers: [
    { id: "l00000000001", name: "Background", followsCamera: true },
    { id: "l00000000002", name: "Main", followsCamera: true },
  ],
  variables: {},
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
    [{ ...MANIFEST, id: "P1" }, /id: Expected an ID/],
    [{ ...MANIFEST, slug: "My Game" }, /slug: The slug takes only a to z/],
    [{ ...MANIFEST, author: "a".repeat(161) }, /author: Expected at most 160 characters/],
    [{ ...MANIFEST, description: "Two\nlines" }, /description: Expected one line/],
    [{ ...MANIFEST, version: "1.0" }, /version: Expected a version such as "0\.1\.0"/],
    [{ ...MANIFEST, gameType: "Role Playing" }, /gameType: Expected a type of game/],
    [{ ...MANIFEST, multiplayer: 0 }, /multiplayer: /],
    [{ ...MANIFEST, automaticPicture: true }, /automaticPicture: Expected false/],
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
      "13:14 settings.width: Expected a whole number",
    ]);
  });

  it("reports unknown and missing keys clearly, at their line", () => {
    const { name: _, ...withoutName } = MANIFEST;
    const problems = problemsOf(ProjectManifestSchema, json({ ...withoutName, team: "x" }));
    expect(problems).toEqual([
      '1:1 Missing key "name"',
      '19:11 Unknown key "team". Remove it or fix its spelling',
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
      '"properties": {"constructor": 1, "prototype": [2], "__proto__": {"__proto__": 3, "constructor": {}}}, "variables": {}, "behaviors": []}';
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
      { ...SCENE, layers: [{ id: "l00000000001", name: " Main", followsCamera: true }] },
      /layers\[0\]\.name: The name must not start/,
    ],
    [
      { ...SCENE, layers: [{ id: "l00000000001", followsCamera: true }] },
      /layers\[0\]: Missing key "name"/,
    ],
  ])("rejects %j", (value, message) => {
    const problems = problemsOf(SceneDefinitionSchema, json(value));
    expect(problems.join("\n")).toMatch(message);
  });

  it("points at the line of the wrong value", () => {
    const text = json({
      ...SCENE,
      layers: [SCENE.layers[0], { id: "bad", name: "Main", followsCamera: true }],
    });
    expect(problemsOf(SceneDefinitionSchema, text)).toEqual([
      "16:13 layers[1].id: Expected an ID: 12 characters from 0-9 and a-z",
    ]);
  });
});

describe("InstanceSchema", () => {
  it.each([
    [{ ...INSTANCE, x: "1" }, /x: Invalid type: Expected number/],
    [{ ...INSTANCE, objectId: "" }, /objectId: Expected an ID/],
    [{ ...INSTANCE, z: 1 }, /^1:\d+ Unknown key "z"/],
    [{ ...INSTANCE, width: 32 }, /both width and height, or neither/],
    [{ ...INSTANCE, width: 32, height: 0 }, /height: Expected a size of at least 1/],
    [{ ...INSTANCE, width: 1.5, height: 1 }, /width: Expected a whole number/],
    [{ ...INSTANCE, width: 1, height: 1_000_001 }, /height: Expected a size of at most 1000000/],
    [{ ...INSTANCE, variables: {} }, /variables: Leave variables out/],
    [{ ...INSTANCE, variables: { lives: null } }, /variables.lives: A variable's initial value/],
  ])("rejects %j", (value, message) => {
    expect(problemsOf(InstanceSchema, JSON.stringify(value)).join("\n")).toMatch(message);
  });

  it("accepts a size, and values for variables", () => {
    const value = { ...INSTANCE, width: 1, height: 1_000_000, variables: { lives: 5 } };
    expect(problemsOf(InstanceSchema, JSON.stringify(value))).toEqual([]);
  });
});

describe("describePath", () => {
  it("writes property, index and quoted keys", () => {
    expect(describePath(["layers", 0, "name"])).toBe("layers[0].name");
    expect(describePath(["properties", "max speed", "$x"])).toBe('properties["max speed"].$x');
    expect(describePath([0])).toBe("[0]");
  });
});

describe("behaviors", () => {
  const platform = { name: "Platform", type: "fennec.platform", properties: {} };
  it.each([
    [
      [{ ...platform, name: "platform" }],
      /behaviors\[0\]\.name: Expected a behavior name in PascalCase/,
    ],
    [[{ ...platform, name: `P${"a".repeat(64)}` }], /behaviors\[0\]\.name: Expected at most 64/],
    [[{ ...platform, type: "Platform" }], /behaviors\[0\]\.type: Expected a plugin type/],
    [[{ ...platform, properties: [] }], /behaviors\[0\]\.properties: Expected a JSON object/],
    [[{ name: "Platform", type: "fennec.platform" }], /behaviors\[0\]: Missing key "properties"/],
    [
      [platform, { ...platform, type: "fennec.solid" }],
      /behaviors\[1\]\.name: Another behavior of this object is already named Platform/,
    ],
    [
      [platform, { ...platform, name: "Jump" }],
      /behaviors\[1\]\.type: This object already has a behavior of the type fennec.platform/,
    ],
    [
      Array.from({ length: 33 }, (_, index) => ({
        ...platform,
        name: `B${index}`,
        type: `a.b${index}`,
      })),
      /behaviors: Expected at most 32 behaviors/,
    ],
    [{}, /behaviors: /],
  ])("rejects the behaviors %j", (behaviors, message) => {
    const problems = problemsOf(ObjectDefinitionSchema, json({ ...OBJECT, behaviors }));
    expect(problems.join("\n")).toMatch(message);
  });

  it("accepts an empty list, and needs one in every object", () => {
    expect(problemsOf(ObjectDefinitionSchema, json({ ...OBJECT, behaviors: [] }))).toEqual([]);
    const { behaviors: _, ...object } = OBJECT;
    expect(problemsOf(ObjectDefinitionSchema, json(object)).join("\n")).toMatch(
      /Missing key "behaviors"/,
    );
  });
});

describe("variables", () => {
  it.each([
    [{ "2lives": 3 }, /variables\["2lives"\]: The variable name "2lives" must start with a letter/],
    [{ __proto__x: 1 }, /variable name "__proto__x" must start with a letter/],
    [{ ["a".repeat(65)]: 1 }, /at most 64 characters/],
    [{ lives: null }, /variables\.lives: A variable's initial value is a number/],
    [{ lives: [3] }, /variables\.lives: A variable's initial value/],
    [{ lives: { max: 3 } }, /variables\.lives: A variable's initial value/],
    [[], /variables: Expected a JSON object/],
  ])("rejects the variables %j", (variables, message) => {
    const problems = problemsOf(ObjectDefinitionSchema, json({ ...OBJECT, variables }));
    expect(problems.join("\n")).toMatch(message);
  });

  it("accepts names in any script, and at most 1000 variables", () => {
    const many = Object.fromEntries(Array.from({ length: 1000 }, (_, index) => [`v${index}`, 0]));
    expect(problemsOf(ProjectManifestSchema, json({ ...MANIFEST, variables: many }))).toEqual([]);
    const accented = { ...MANIFEST, variables: { épée: "", vie_2: 1 } };
    expect(problemsOf(ProjectManifestSchema, json(accented))).toEqual([]);
    const tooMany = { ...MANIFEST, variables: { ...many, extra: 1 } };
    expect(problemsOf(ProjectManifestSchema, json(tooMany)).join("\n")).toMatch(
      /at most 1000 variables, not 1001/,
    );
  });

  it("needs variables in every file, and followsCamera on every layer", () => {
    const { variables: _, ...scene } = SCENE;
    expect(problemsOf(SceneDefinitionSchema, json(scene)).join("\n")).toMatch(
      /Missing key "variables"/,
    );
    const layers = [{ id: "l00000000001", name: "Main" }];
    expect(problemsOf(SceneDefinitionSchema, json({ ...SCENE, layers })).join("\n")).toMatch(
      /layers\[0\]: Missing key "followsCamera"/,
    );
  });
});
