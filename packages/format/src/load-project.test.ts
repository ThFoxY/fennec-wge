import { readFixtureProject, withoutImages } from "@fennec-wge/test-utils";
import { describe, expect, it } from "vitest";
import type { JsonValue } from "./canonical-json.ts";
import { formatProject } from "./format-project.ts";
import { firstDifferentLine, loadProject } from "./load-project.ts";
import { MANIFEST_PATH, type Migration } from "./migrations.ts";
import { createProblem, formatProblem, type ProblemCode } from "./problems.ts";
import { type Project, saveProject } from "./save-project.ts";

const SAMPLE = readFixtureProject("sample");
const PLAYER = "objects/player.object.json";
const COIN = "objects/coin.object.json";
const SCORE = "objects/score-display.object.json";
const LEVEL = "scenes/level-1/scene.json";
const LEVEL_INSTANCES = "scenes/level-1/instances.jsonl";

/** The sample project with some files replaced (a string) or removed (undefined). */
function sampleWith(changes: Record<string, string | undefined>): Map<string, string> {
  const files = new Map(SAMPLE);
  for (const [path, text] of Object.entries(changes)) {
    if (text === undefined) files.delete(path);
    else files.set(path, text);
  }
  return files;
}

/** Replaces `search` in a sample file, failing if it is not there. */
function edit(path: string, search: string, replacement: string): Record<string, string> {
  const text = SAMPLE.get(path) ?? "";
  expect(text).toContain(search);
  return { [path]: text.replace(search, replacement) };
}

/** Loads files and returns their problems as `file:line:column code message` lines. */
function problemsOf(files: ReadonlyMap<string, string>): string[] {
  return loadProject(files).problems.map(formatProblem);
}

function codesOf(files: ReadonlyMap<string, string>): ProblemCode[] {
  return loadProject(files).problems.map((problem) => problem.code);
}

describe("loading the sample project", () => {
  it("finds no problem", () => {
    expect(loadProject(SAMPLE).problems).toEqual([]);
  });

  it("saves byte-identical files (M1 acceptance test)", () => {
    const { project } = loadProject(SAMPLE);
    expect(project).toBeDefined();
    if (project === undefined) return;
    expect(saveProject(project, SAMPLE)).toEqual(withoutImages(SAMPLE));
  });

  it("gives the same bytes when saved twice", () => {
    const { project } = loadProject(SAMPLE);
    if (project === undefined) throw new Error("The sample must load");
    const once = saveProject(project, SAMPLE);
    const reloaded = loadProject(new Map([...SAMPLE, ...once])).project;
    if (reloaded === undefined) throw new Error("The saved sample must load");
    expect(saveProject(reloaded, once)).toEqual(once);
  });

  it("reads every entity, sorted by ID, and keeps the event sheet", () => {
    const { project } = loadProject(SAMPLE);
    expect(project?.manifest.name).toBe("Sample Platformer");
    expect(project?.objects.map((object) => object.name)).toEqual([
      "Coin",
      "Ground",
      "Player",
      "ScoreDisplay",
    ]);
    expect(project?.scenes.map((scene) => scene.definition.name)).toEqual(["Level 1", "Game Over"]);
    const [level, gameOver] = project?.scenes ?? [];
    expect(level?.instances).toHaveLength(6);
    expect(level?.events).toBe(SAMPLE.get("scenes/level-1/level-1.events"));
    expect(gameOver?.instances).toEqual([]);
    expect(gameOver !== undefined && "events" in gameOver).toBe(false);
  });

  it("ignores files that are neither project files nor images", () => {
    const files = sampleWith({ "assets/music.ogg": "\u0000OGG", "README.md": "# Game" });
    expect(problemsOf(files)).toEqual([]);
  });
});

describe("images", () => {
  const GRID =
    '{\n  "filtering": "pixel",\n  "grid": {\n    "cellHeight": 16,\n    "cellWidth": 16,\n    "columns": 4,\n    "offsetX": 0,\n    "offsetY": 0,\n    "rows": 1,\n    "spacingX": 0,\n    "spacingY": 0\n  }\n}\n';

  it("reads each image with its settings, sorted by path, never reading the image", () => {
    const { project, problems } = loadProject(
      sampleWith({
        "assets/b.png": "not read",
        "assets/b.png.json": GRID,
        "assets/a.webp": "",
        "assets/a.webp.json": '{\n  "filtering": "smooth",\n  "grid": null\n}\n',
      }),
    );
    expect(problems).toEqual([]);
    const images = project?.images.filter(
      (image) => image.path.startsWith("assets/a") || image.path.startsWith("assets/b"),
    );
    expect(images).toEqual([
      { path: "assets/a.webp", settings: { filtering: "smooth", grid: null } },
      {
        path: "assets/b.png",
        settings: {
          filtering: "pixel",
          grid: {
            cellWidth: 16,
            cellHeight: 16,
            columns: 4,
            rows: 1,
            offsetX: 0,
            offsetY: 0,
            spacingX: 0,
            spacingY: 0,
          },
        },
      },
    ]);
  });

  it("gives an image with no settings file the default settings, for fennec format to write", () => {
    const { project, problems } = loadProject(sampleWith({ "assets/new.png": "" }));
    expect(problems.map(formatProblem)).toEqual([
      "assets/new.png  error  not-canonical  This image has no settings file, assets/new.png.json. Run fennec format to create it: a plain image with the project's filtering",
    ]);
    expect(project?.images.find((image) => image.path === "assets/new.png")).toEqual({
      path: "assets/new.png",
      settings: { filtering: "project", grid: null },
    });
  });

  it("reports settings with no image", () => {
    expect(problemsOf(sampleWith({ "assets/gone.png.json": GRID }))).toEqual([
      "assets/gone.png.json  error  missing-file  There is no image assets/gone.png for these settings. Restore the image, or delete this file",
    ]);
  });

  it("reports invalid settings at their line", () => {
    const files = sampleWith({
      "assets/b.png": "",
      "assets/b.png.json": GRID.replace('"columns": 4', '"columns": 0').replace(
        '"pixel"',
        '"blurry"',
      ),
    });
    expect(problemsOf(files)).toEqual([
      "assets/b.png.json:2:16  error  invalid-value  filtering: Expected one of: project, smooth, pixel",
      "assets/b.png.json:6:16  error  invalid-value  grid.columns: Expected at least 1",
    ]);
    expect(loadProject(files).project).toBeUndefined();
  });

  it("reports unreadable settings once", () => {
    expect(codesOf(sampleWith({ "assets/b.png": "", "assets/b.png.json": "{" }))).toEqual([
      "json-syntax",
    ]);
  });

  it("reports settings that are not canonical", () => {
    const files = sampleWith({
      "assets/b.png": "",
      "assets/b.png.json": GRID.replaceAll("\n", "\r\n"),
    });
    expect(codesOf(files)).toEqual(["not-canonical"]);
  });
});

describe("image sizes", () => {
  const png = (width: number, height: number): Uint8Array => {
    const bytes = new Uint8Array(24);
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);
    new DataView(bytes.buffer).setUint32(16, width);
    new DataView(bytes.buffer).setUint32(20, height);
    return bytes;
  };

  it("reads them from the headers given, and reports an image that is not one", () => {
    const images = [...SAMPLE.keys()].filter((path) => /\.png$/i.test(path)).sort();
    expect(images.length).toBeGreaterThan(1);
    const [first, second] = images as [string, string];
    const { project, problems } = loadProject(SAMPLE, {
      imageHeaders: new Map([
        [first, png(32, 16)],
        [second, new Uint8Array([1, 2, 3])],
      ]),
    });
    const sized = project?.images.find((image) => image.path === first);
    expect(sized).toMatchObject({ width: 32, height: 16 });
    expect(project?.images.find((image) => image.path === second)).not.toHaveProperty("width");
    expect(problems.map(formatProblem)).toEqual([
      `${second}  error  unreadable-file  Fennec cannot read this image's size in its first 64 KiB: it must be a PNG, JPEG or WebP file that gives its size there`,
    ]);
  });
});

describe("checking object properties", () => {
  it("reports what the check finds, at the property's line", () => {
    const { problems } = loadProject(SAMPLE, {
      checkProperties: (object) =>
        object.name === "ScoreDisplay"
          ? [
              { path: ["text"], message: "Expected a number", code: "invalid-value" },
              { path: ["missing", 0], message: "Nothing here", code: "broken-reference" },
            ]
          : [],
    });
    expect(problems.map(formatProblem)).toEqual([
      "objects/score-display.object.json:6:17  error  broken-reference  properties.missing[0]: Nothing here",
      "objects/score-display.object.json:7:13  error  invalid-value  properties.text: Expected a number",
    ]);
  });

  it("reports a behavior's properties at their line", () => {
    const { problems } = loadProject(
      sampleWith(
        edit(
          PLAYER,
          '"behaviors": []',
          '"behaviors": [\n    {\n      "name": "Platform",\n      "properties": {\n        "gravity": -1\n      },\n      "type": "fennec.platform"\n    }\n  ]',
        ),
      ),
      {
        checkProperties: (object) =>
          object.behaviors.length === 0
            ? []
            : [{ path: ["gravity"], behavior: 0, message: "Too low", code: "invalid-value" }],
      },
    );
    expect(problems.map(formatProblem)).toEqual([
      "objects/player.object.json:6:20  error  invalid-value  behaviors[0].properties.gravity: Too low",
    ]);
  });

  it("waits for fennec format before checking objects that use an image with no settings", () => {
    const { problems } = loadProject(
      sampleWith({
        "assets/new.png": "",
        ...edit(SCORE, '"text": "Score: 0"', '"text": "assets/new.png"'),
      }),
      { checkProperties: () => [{ path: [], message: "Wrong", code: "invalid-value" }] },
    );
    const files = problems.map((problem) => problem.file);
    expect(files).toContain("assets/new.png");
    expect(files).toContain(PLAYER);
    expect(files).not.toContain(SCORE);
  });

  it("gives the check the settings of every image", () => {
    const seen: string[] = [];
    loadProject(
      sampleWith({
        "assets/b.png": "",
        "assets/b.png.json": '{\n  "filtering": "project",\n  "grid": null\n}\n',
      }),
      {
        checkProperties: (_object, images) => {
          seen.push(...images.keys());
          return [];
        },
      },
    );
    expect(seen).toContain("assets/b.png");
  });
});

describe("missing and unreadable files", () => {
  it("reports a folder without fennec.json", () => {
    const result = loadProject(new Map([["README.md", "hello"]]));
    expect(result.project).toBeUndefined();
    expect(result.problems.map(formatProblem)).toEqual([
      "fennec.json  error  missing-file  This folder has no fennec.json, so it is not a Fennec project",
    ]);
  });

  it("reports a JSON syntax error at its line and keeps checking other files", () => {
    const result = loadProject(
      sampleWith({
        ...edit(SCORE, '"text": "Score: 0"', '"text": "Score: 0",'),
        ...edit(PLAYER, '"Player"', "42"),
      }),
    );
    expect(result.project).toBeUndefined();
    expect(result.problems.map(formatProblem)).toEqual([
      "objects/player.object.json:5:11  error  invalid-value  name: Invalid type: Expected string but received 42",
      'objects/score-display.object.json:8:3  error  json-syntax  Expected a key in double quotes, found character "}"',
    ]);
  });

  it("reports a duplicated key, as a Git merge can leave", () => {
    expect(problemsOf(sampleWith(edit(PLAYER, '"id"', '"name": "Hero",\n  "id"')))).toEqual([
      'objects/player.object.json:6:3  error  duplicate-key  The key "name" appears twice in the same object',
    ]);
  });

  it("reports a broken line of instances.jsonl at its line", () => {
    const files = sampleWith(edit(LEVEL_INSTANCES, '"x":160', '"x":'));
    expect(problemsOf(files)).toEqual([
      'scenes/level-1/instances.jsonl:4:77  error  json-syntax  Expected a JSON value, found character ","',
    ]);
  });

  it("reports a scene folder without scene.json", () => {
    expect(codesOf(sampleWith({ [LEVEL]: undefined }))).toEqual(["missing-file"]);
  });

  it("reports a missing instances.jsonl as fixable", () => {
    const result = loadProject(sampleWith({ "scenes/game-over/instances.jsonl": undefined }));
    expect(result.project).toBeDefined();
    expect(result.problems).toMatchObject([
      { code: "not-canonical", fixable: true, file: "scenes/game-over/instances.jsonl" },
    ]);
  });

  it("warns about files the format does not define", () => {
    const result = loadProject(
      sampleWith({ "objects/notes.txt": "x", "scenes/level-1/old.events": "x" }),
    );
    expect(result.project).toBeDefined();
    expect(
      result.problems.map((problem) => [problem.code, problem.severity, problem.file]),
    ).toEqual([
      ["unknown-file", "warning", "objects/notes.txt"],
      ["unknown-file", "warning", "scenes/level-1/old.events"],
    ]);
  });
});

describe("format versions", () => {
  it("refuses a project newer than this Fennec, pointing at the version", () => {
    const result = loadProject(
      sampleWith(edit(MANIFEST_PATH, '"formatVersion": 1', '"formatVersion": 2')),
    );
    expect(result.project).toBeUndefined();
    expect(result.problems.map(formatProblem)).toEqual([
      "fennec.json:5:20  error  unsupported-version  This project uses format version 2, but this Fennec reads versions up to 1. Update Fennec to open it",
    ]);
  });

  it("refuses an invalid version", () => {
    const files = sampleWith(edit(MANIFEST_PATH, '"formatVersion": 1', '"formatVersion": "1"'));
    expect(codesOf(files)).toEqual(["unsupported-version"]);
  });

  describe("with a test migration from version 1 to 2", () => {
    const renameGround: Migration = {
      from: 1,
      description: "Rename Ground to Floor",
      migrate: (documents) => {
        const ground = documents.get("objects/ground.object.json") as Record<string, JsonValue>;
        documents.delete("objects/ground.object.json");
        documents.set("objects/floor.object.json", { ...ground, name: "Floor" });
        return documents;
      },
    };
    const options = { migrations: [renameGround], targetVersion: 2 };

    it("migrates an older project and warns that it is outdated", () => {
      const result = loadProject(SAMPLE, options);
      expect(result.problems.map(formatProblem)).toEqual([
        "fennec.json  warning  outdated-version  This project uses format version 1; the current version is 2. Run fennec format to upgrade it",
      ]);
      expect(result.project?.manifest.formatVersion).toBe(2);
      expect(result.project?.objects.map((object) => object.name)).toContain("Floor");
    });

    it("reports a migration that fails on unexpected data instead of throwing", () => {
      const failing: Migration = {
        from: 1,
        description: "Fails",
        migrate: () => {
          throw new Error("objects/coin.object.json has no name");
        },
      };
      const result = loadProject(SAMPLE, { migrations: [failing], targetVersion: 2 });
      expect(result.project).toBeUndefined();
      expect(result.problems.map(formatProblem)).toEqual([
        "fennec.json  error  unsupported-version  Fennec could not upgrade this project from format version 1: objects/coin.object.json has no name",
      ]);
    });

    it("does not migrate a project with unreadable files", () => {
      const result = loadProject(sampleWith({ [COIN]: "{" }), options);
      expect(result.project).toBeUndefined();
      expect(result.problems.map((problem) => problem.code)).toEqual(["json-syntax"]);
    });

    it("reports schema problems after migrating, without line numbers", () => {
      const result = loadProject(sampleWith(edit(COIN, '"Items"', '"/Items"')), options);
      expect(result.problems.map(formatProblem)).toEqual([
        "fennec.json  warning  outdated-version  This project uses format version 1; the current version is 2. Run fennec format to upgrade it",
        'objects/coin.object.json  error  invalid-value  folder: The folder must not start or end with "/" or contain "//"',
      ]);
    });
  });
});

describe("consistency", () => {
  it("reports an ID used twice, naming the first use", () => {
    const files = sampleWith(edit(COIN, '"c0i5n4k2m8qz"', '"p3l9y8e7r2ab"'));
    expect(problemsOf(files)).toContain(
      'objects/player.object.json:4:9  error  duplicate-id  The ID "p3l9y8e7r2ab" is already used by the object at objects/coin.object.json:4. Give this object a new ID',
    );
  });

  it("reports IDs shared by layers and instances too", () => {
    const files = sampleWith(edit(LEVEL_INSTANCES, '"id":"1q2w3e4r5t6y"', '"id":"0b7mz3k1q9xd"'));
    expect(problemsOf(files)).toContain(
      'scenes/level-1/instances.jsonl:1:7  error  duplicate-id  The ID "0b7mz3k1q9xd" is already used by the layer at scenes/level-1/scene.json:8. Give this instance a new ID',
    );
  });

  it("reports two objects whose names give the same file name", () => {
    const copy = (SAMPLE.get(PLAYER) ?? "")
      .replace('"p3l9y8e7r2ab"', '"x00000000001"')
      .replace('"Player"', '"PLAYER"');
    const result = loadProject(sampleWith({ "objects/player-copy.object.json": copy }));
    expect(result.problems.map(formatProblem)).toEqual([
      'objects/player-copy.object.json:5:11  error  file-name-mismatch  The object "PLAYER" should be saved as objects/player.object.json. Run fennec format to rename the file',
      'objects/player.object.json:5:11  error  duplicate-name  The objects "PLAYER" and "Player" would both be saved as "player". Rename one of them',
    ]);
  });

  it("reports two scenes whose names give the same folder", () => {
    const files = sampleWith(edit("scenes/game-over/scene.json", '"Game Over"', '"Level-1"'));
    expect(codesOf(files)).toEqual(["file-name-mismatch", "duplicate-name"]);
  });

  it("reports two layers of one scene with the same name", () => {
    expect(problemsOf(sampleWith(edit(LEVEL, '"HUD"', '"Main"')))).toEqual([
      'scenes/level-1/scene.json:19:15  error  duplicate-name  This scene already has a layer named "Main". Rename one of them',
    ]);
  });

  it("checks that the picture of the project is one of its images", () => {
    const withPicture = (picture: string) =>
      problemsOf(
        sampleWith(edit(MANIFEST_PATH, '  "settings"', `  "picture": "${picture}",\n  "settings"`)),
      );
    expect(withPicture("assets/sprites/fennec.png")).toEqual([]);
    expect(withPicture("../secret.png")).toEqual([
      'fennec.json:10:14  error  broken-reference  The picture of the project, "../secret.png", is not an image of assets/',
    ]);
  });

  it("warns about a project without a scene", () => {
    const files = new Map([...SAMPLE].filter(([path]) => !path.startsWith("scenes/")));
    expect(problemsOf(files)).toEqual([
      "fennec.json  warning  no-scene  The project has no scene, so the game cannot be played",
    ]);
  });

  it("sorts scenes by their order, then by their ID", () => {
    const names = (order: string) =>
      loadProject(
        sampleWith({
          "scenes/game-over/scene.json": (SAMPLE.get("scenes/game-over/scene.json") ?? "").replace(
            '"order": 2',
            `"order": ${order}`,
          ),
        }),
      ).project?.scenes.map(({ definition }) => definition.name);
    expect(names("0.5")).toEqual(["Game Over", "Level 1"]);
    expect(names("1")).toEqual(["Level 1", "Game Over"]);
  });

  it("reports instances that use a missing object or a layer of another scene", () => {
    const files = sampleWith(
      edit(
        LEVEL_INSTANCES,
        '"layerId":"9e2r8w4t6y1u","objectId":"g7r0u6n1d4wv"',
        '"layerId":"h2j6k8l1z3xc","objectId":"000000000000"',
      ),
    );
    expect(problemsOf(files)).toEqual([
      'scenes/level-1/instances.jsonl:1:32  error  broken-reference  The instance "1q2w3e4r5t6y" is on the layer "h2j6k8l1z3xc", which this scene does not have',
      'scenes/level-1/instances.jsonl:1:58  error  broken-reference  The instance "1q2w3e4r5t6y" uses the object "000000000000", which does not exist',
    ]);
  });

  it("keeps the size and variables of an instance, and checks them with its object", () => {
    const set = (variables: string) =>
      sampleWith(
        edit(
          LEVEL_INSTANCES,
          '{"id":"5n6m7b8v9c0x","layerId":"9e2r8w4t6y1u","objectId":"p3l9y8e7r2ab","x":32,"y":200}',
          `{"height":48,"id":"5n6m7b8v9c0x","layerId":"9e2r8w4t6y1u","objectId":"p3l9y8e7r2ab","variables":${variables},"width":64,"x":32,"y":200}`,
        ),
      );
    const files = set('{"lives":5}');
    const { project, problems } = loadProject(files);
    expect(problems).toEqual([]);
    expect(project && saveProject(project).get(LEVEL_INSTANCES)).toBe(files.get(LEVEL_INSTANCES));
    expect(problemsOf(set('{"constructor":1,"lives":"5"}'))).toEqual([
      'scenes/level-1/instances.jsonl:2:112  error  broken-reference  The instance "5n6m7b8v9c0x" sets the variable "constructor", which the object "Player" does not have',
      'scenes/level-1/instances.jsonl:2:122  error  invalid-value  The instance "5n6m7b8v9c0x" sets the variable "lives", which is a number, to a string',
    ]);
  });

  it("reports files named after an old name, as fixable", () => {
    const files = sampleWith({
      ...edit(COIN, '"Coin"', '"Gem"'),
      ...edit(LEVEL, '"Level 1"', '"Forest"'),
    });
    const result = loadProject(files);
    expect(result.project).toBeDefined();
    expect(
      result.problems.map((problem) => [problem.code, problem.fixable, problem.message]),
    ).toEqual([
      [
        "file-name-mismatch",
        true,
        'The object "Gem" should be saved as objects/gem.object.json. Run fennec format to rename the file',
      ],
      [
        "file-name-mismatch",
        true,
        'The scene "Forest" should be saved in scenes/forest/. Run fennec format to rename the folder',
      ],
    ]);
  });
});

describe("folders", () => {
  const FLYING = "folders/enemies/flying.folder.json";
  const folder = (path: string) => `{\n  "color": "#a7b7e0",\n  "path": "${path}"\n}\n`;

  it("loads and saves the folders with a color, or empty", () => {
    const files = sampleWith({
      [FLYING]: folder("Enemies/Flying"),
      "folders/bosses.folder.json": '{\n  "path": "Bosses"\n}\n',
    });
    const { project, problems } = loadProject(files);
    expect(problems).toEqual([]);
    expect(project?.folders).toEqual([
      { path: "Bosses" },
      { path: "Enemies/Flying", color: "#a7b7e0" },
    ]);
    if (project !== undefined) expect(saveProject(project, files)).toEqual(withoutImages(files));
  });

  it("reports two folders with one file, and a file with another name", () => {
    const files = sampleWith({
      [FLYING]: folder("Enemies/Flying"),
      "folders/bats.folder.json": folder("Enemies/flying"),
    });
    expect(problemsOf(files)).toEqual([
      `folders/bats.folder.json:3:11  error  file-name-mismatch  The folder "Enemies/flying" should be saved as ${FLYING}. Run fennec format to rename the file`,
      `${FLYING}:3:11  error  duplicate-name  The folders "Enemies/flying" and "Enemies/Flying" would both be saved as ${FLYING}. Rename or delete one of them`,
    ]);
  });

  it("renames the file of a folder when formatting", () => {
    const files = sampleWith({ "folders/bats.folder.json": folder("Enemies/Flying") });
    const { ok, write, remove } = formatProject(files);
    expect({ ok, write: [...write.keys()], remove }).toEqual({
      ok: true,
      write: [FLYING],
      remove: ["folders/bats.folder.json"],
    });
  });

  it("refuses a color or a path the format does not have", () => {
    const files = sampleWith({ [FLYING]: '{ "color": "red", "path": "" }' });
    expect(problemsOf(files)).toEqual([
      expect.stringContaining("color: Expected a color such as"),
      expect.stringContaining("path: The folder must not be empty"),
    ]);
  });
});

describe("data kept exactly", () => {
  it("keeps property keys such as constructor and __proto__ through load and save", () => {
    const files = sampleWith(
      edit(
        SCORE,
        '"text": "Score: 0"',
        '"text": "Score: 0",\n    "constructor": 1,\n    "__proto__": {\n      "prototype": true\n    }',
      ),
    );
    const result = loadProject(files);
    expect(result.problems.map((problem) => problem.code)).toEqual(["not-canonical"]);
    if (result.project === undefined) throw new Error("The project must load");
    const saved = saveProject(result.project, files).get(SCORE) ?? "";
    expect(saved).toContain('"__proto__": {\n      "prototype": true\n    }');
    expect(saved).toContain('"constructor": 1');
  });

  it("keeps the event sheet of a scene folder whose name differs only by case", () => {
    const files = new Map(
      [...SAMPLE].map(([path, text]) => [path.replace("scenes/level-1/", "scenes/Level-1/"), text]),
    );
    const result = loadProject(files);
    expect(result.problems.map((problem) => problem.code)).toEqual(["file-name-mismatch"]);
    expect(result.project?.scenes[0]?.events).toBe(SAMPLE.get("scenes/level-1/level-1.events"));
  });

  it("refuses two event sheets whose names differ only by case, so format loses neither", () => {
    const files = sampleWith({ "scenes/level-1/Level-1.events": "other events\n" });
    const result = loadProject(files);
    expect(result.project).toBeUndefined();
    expect(result.problems.map(formatProblem)).toEqual([
      "scenes/level-1/level-1.events  error  duplicate-name  The scene folder scenes/level-1/ has two event sheets, Level-1.events and level-1.events. Keep only one",
    ]);
  });
});

describe("the checkEvents option", () => {
  const SHEET = "scenes/level-1/level-1.events";

  it("checks each event sheet with the project, and reports its problems", () => {
    const seen: string[] = [];
    const result = loadProject(SAMPLE, {
      checkEvents: (file, text, project) => {
        seen.push(`${file} ${project.objects.length} ${JSON.stringify(text)}`);
        return {
          problems: [createProblem("event-syntax", { file, line: 1, column: 2 }, "Bad line")],
        };
      },
    });
    expect(seen).toEqual([`${SHEET} 4 ${JSON.stringify(SAMPLE.get(SHEET))}`]);
    expect(result.problems.map(formatProblem)).toEqual([
      `${SHEET}:1:2  error  event-syntax  Bad line`,
    ]);
    expect(result.project?.scenes[0]?.events).toBe(SAMPLE.get(SHEET));
  });

  it("keeps the canonical text it gives, so a sheet that differs is not canonical", () => {
    const result = loadProject(SAMPLE, {
      checkEvents: () => ({ problems: [], formatted: "# formatted\n" }),
    });
    expect(result.project?.scenes[0]?.events).toBe("# formatted\n");
    expect(result.problems.map(formatProblem)).toEqual([
      `${SHEET}:1  error  not-canonical  This file is not in canonical form; first difference at line 1. Run fennec format to fix it`,
    ]);
  });

  it("checks functions.events once, with no scene, and saves its canonical text", () => {
    const seen: string[] = [];
    const result = loadProject(sampleWith({ "functions.events": "function f( )\n" }), {
      checkEvents: (file, _text, _project, scene) => {
        seen.push(`${file} ${scene === undefined ? "no scene" : scene.definition.name}`);
        return file === "functions.events"
          ? { problems: [], formatted: "function f()\n" }
          : { problems: [] };
      },
    });
    expect(seen).toEqual([`${SHEET} Level 1`, "functions.events no scene"]);
    expect(result.project?.functions).toBe("function f()\n");
    expect(result.problems.map(formatProblem)).toEqual([
      "functions.events:1  error  not-canonical  This file is not in canonical form; first difference at line 1. Run fennec format to fix it",
    ]);
    const saved = saveProject(result.project as Project);
    expect(saved.get("functions.events")).toBe("function f()\n");
  });

  it("names the sheet's real file when its name differs by case", () => {
    const files = new Map(
      [...SAMPLE].map(([path, text]) => [path.replace("level-1.events", "Level-1.events"), text]),
    );
    const seen: string[] = [];
    loadProject(files, {
      checkEvents: (file) => {
        seen.push(file);
        return { problems: [] };
      },
    });
    expect(seen).toEqual(["scenes/level-1/Level-1.events"]);
  });
});

describe("canonical form", () => {
  it("reports a valid file that is not in canonical form, at the first different line", () => {
    const reordered = (SAMPLE.get(MANIFEST_PATH) ?? "").replace(
      /( {2}"author": "",\n)( {2}"copyright": "",\n)/,
      "$2$1",
    );
    expect(problemsOf(sampleWith({ [MANIFEST_PATH]: reordered }))).toEqual([
      "fennec.json:2  error  not-canonical  This file is not in canonical form; first difference at line 2. Run fennec format to fix it",
    ]);
  });

  it("mentions CRLF line endings", () => {
    const files = sampleWith({ [PLAYER]: (SAMPLE.get(PLAYER) ?? "").replaceAll("\n", "\r\n") });
    expect(problemsOf(files)).toEqual([
      "objects/player.object.json:1  error  not-canonical  This file is not in canonical form (it uses CRLF line endings); first difference at line 1. Run fennec format to fix it",
    ]);
  });

  it.each([
    [
      "unsorted instances",
      LEVEL_INSTANCES,
      (text: string) => `${text.split("\n").reverse().join("\n").slice(1)}\n`,
    ],
    [
      "a number written 120.0",
      LEVEL_INSTANCES,
      (text: string) => text.replace('"x":32', '"x":32.0'),
    ],
    ["a missing final newline", PLAYER, (text: string) => text.trimEnd()],
    ["a byte order mark", PLAYER, (text: string) => `\uFEFF${text}`],
    [
      "a modified event sheet is not checked",
      "scenes/level-1/level-1.events",
      (text: string) => text,
    ],
  ])("checks %s", (name, path, change) => {
    const files = sampleWith({ [path]: change(SAMPLE.get(path) ?? "") });
    const expected = name.endsWith("not checked") ? [] : ["not-canonical"];
    expect(codesOf(files)).toEqual(expected);
  });

  it("warns when a generated Git block is missing or out of date, keeping user lines", () => {
    const files = sampleWith({ ".gitignore": undefined, ".gitattributes": "*.psd binary\n" });
    const result = loadProject(files);
    expect(result.problems.map(formatProblem)).toEqual([
      ".gitattributes  warning  generated-file  The Fennec block in .gitattributes is out of date. Run fennec format to update it",
      ".gitignore  warning  generated-file  The Fennec block in .gitignore is missing. Run fennec format to update it",
    ]);
    if (result.project === undefined) throw new Error("The project must load");
    expect(saveProject(result.project, files).get(".gitattributes")).toMatch(
      /^\*\.psd binary\n\n# >>> fennec/,
    );
  });

  it("is not checked while the project has an error format cannot fix", () => {
    const files = sampleWith({
      ...edit(LEVEL_INSTANCES, '"objectId":"g7r0u6n1d4wv"', '"objectId":"000000000000"'),
      [PLAYER]: (SAMPLE.get(PLAYER) ?? "").trimEnd(),
    });
    expect(codesOf(files)).toEqual(["broken-reference"]);
  });
});

describe("firstDifferentLine", () => {
  it("finds the first line that differs", () => {
    expect(firstDifferentLine("a\nb\nc", "a\nx\nc")).toBe(2);
    expect(firstDifferentLine("a\nb", "a\nb\nc")).toBe(3);
    expect(firstDifferentLine("same", "same")).toBe(1);
  });
});

describe("large and hostile projects", () => {
  it("checks a valid scene with 20,000 layers in linear time", () => {
    const { project } = loadProject(SAMPLE);
    if (project === undefined) throw new Error("The sample must load");
    const extraLayers = Array.from({ length: 20_000 }, (_, index) => ({
      id: index.toString(36).padStart(12, "0"),
      name: `Layer ${index}`,
      followsCamera: true,
    }));
    const big = {
      ...project,
      scenes: project.scenes.map((scene, index) =>
        index === 0
          ? {
              ...scene,
              definition: {
                ...scene.definition,
                layers: [...scene.definition.layers, ...extraLayers],
              },
            }
          : scene,
      ),
    };
    expect(loadProject(new Map([...SAMPLE, ...saveProject(big, SAMPLE)])).problems).toEqual([]);
  });

  it("keeps at most 100 problems per file, and says how many more there are", () => {
    const files = sampleWith({ [LEVEL_INSTANCES]: "{}\n".repeat(10_000) });
    const problems = loadProject(files).problems.filter(
      (problem) => problem.file === LEVEL_INSTANCES,
    );
    expect(problems).toHaveLength(101);
    expect(problems[0]).toMatchObject({
      code: "invalid-value",
      severity: "error",
      message:
        "49900 more problems in this file are not shown. Fix the others first, then check again",
    });
  });
});
