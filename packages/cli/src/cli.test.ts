import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { REPLAY_CHECKPOINT_TICKS as FORMAT_CHECKPOINT_TICKS } from "@fennec-wge/format";
import { REPLAY_CHECKPOINT_TICKS } from "@fennec-wge/runtime";
import { copyFixtureProject, readFixtureProject, readFolderFiles } from "@fennec-wge/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { EXIT_CODES, HELP, runCli } from "./cli.ts";

const temporaryFolders: string[] = [];

afterEach(() => {
  for (const folder of temporaryFolders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** A fresh copy of the sample project, in a temporary folder. */
function sampleCopy(): string {
  const parent = mkdtempSync(join(tmpdir(), "fennec-"));
  temporaryFolders.push(parent);
  const folder = join(parent, "sample");
  copyFixtureProject("sample", folder);
  return folder;
}

/** Replaces text in a file of a project folder. */
function editFile(folder: string, path: string, search: string, replacement: string): void {
  const file = join(folder, path);
  const text = readFileSync(file, "utf8");
  expect(text).toContain(search);
  writeFileSync(file, text.replace(search, replacement));
}

/** Runs the CLI and captures its output. */
async function run(args: readonly string[], cwd = process.cwd()) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const code = await runCli(args, {
    stdout: (line) => stdout.push(line),
    stderr: (line) => stderr.push(line),
    cwd,
  });
  return { code, stdout, stderr };
}

describe("usage", () => {
  it.each([["--help"], ["-h"], ["check", "--help"]])("prints help for %s", async (...args) => {
    expect(await run(args)).toEqual({ code: EXIT_CODES.ok, stdout: [HELP], stderr: [] });
  });

  it("prints the version of the package", async () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as {
      version: string;
    };
    expect((await run(["--version"])).stdout).toEqual([manifest.version]);
    expect((await run(["-v"])).code).toBe(EXIT_CODES.ok);
  });

  it.each([
    [[], "fennec: Missing command."],
    [["build"], 'fennec: Unknown command "build".'],
    [["check", "a", "b"], "fennec: Too many arguments: b."],
    [["check", "--fix"], "fennec: Unknown option '--fix'"],
    [["check", "--update"], "fennec: --update works only with fennec test."],
  ])("rejects %j with exit code 2", async (args, message) => {
    const result = await run(args);
    expect(result.code).toBe(EXIT_CODES.usage);
    expect(result.stdout).toEqual([]);
    expect(result.stderr[0]).toContain(message);
    expect(result.stderr[1]).toBe("Run fennec --help for usage.");
  });

  it.each(["check", "format"])("%s refuses a folder that is not a project", async (command) => {
    const empty = mkdtempSync(join(tmpdir(), "fennec-"));
    temporaryFolders.push(empty);
    expect(await run([command, empty])).toMatchObject({
      code: EXIT_CODES.usage,
      stderr: [expect.stringContaining("has no fennec.json, so it is not a Fennec project")],
    });
    expect(await run([command, join(empty, "missing")])).toMatchObject({
      code: EXIT_CODES.usage,
      stderr: [expect.stringContaining("is not a folder")],
    });
  });

  it("names the folder as typed, never as an absolute path", async () => {
    const parent = mkdtempSync(join(tmpdir(), "fennec-"));
    temporaryFolders.push(parent);
    expect((await run(["check", "missing"], parent)).stderr).toEqual([
      "fennec: missing is not a folder",
    ]);
    expect((await run(["check"], parent)).stderr).toEqual([
      "fennec: . has no fennec.json, so it is not a Fennec project",
    ]);
  });
});

describe("fennec check", () => {
  it("finds no problem in the sample project", async () => {
    expect(await run(["check", sampleCopy()])).toEqual({
      code: EXIT_CODES.ok,
      stdout: ["No problems found in 24 files."],
      stderr: [],
    });
  });

  it("checks the properties of built-in objects, at their line", async () => {
    const folder = sampleCopy();
    editFile(folder, "objects/ground.object.json", '"cell": 0', '"cell": 9');
    editFile(folder, "objects/coin.object.json", '"assets/sprites/gem-3.png"', '"assets/gem.png"');
    expect(await run(["check", folder])).toEqual({
      code: EXIT_CODES.problems,
      stdout: [
        "objects/coin.object.json:21:22  error  broken-reference  properties.animations.spin.frames[3].image: There is no image assets/gem.png in the project. Images go in assets/",
        'objects/ground.object.json:7:13  error  invalid-value  properties.cell: assets/tiles/desert.png is a grid of 4 cells: give "cell", a whole number from 0 to 3',
        "2 errors, 0 warnings.",
      ],
      stderr: [],
    });
  });

  it("reports a misspelled built-in object type, and leaves other types to their plugins", async () => {
    const folder = sampleCopy();
    editFile(folder, "objects/ground.object.json", '"fennec.backdrop"', '"fennec.backdrops"');
    editFile(folder, "objects/coin.object.json", '"fennec.active"', '"community.spinner"');
    expect(await run(["check", folder])).toEqual({
      code: EXIT_CODES.problems,
      stdout: [
        'objects/ground.object.json:6:17  error  invalid-value  properties: There is no built-in object type "fennec.backdrops". The built-in types are fennec.backdrop, fennec.active, fennec.text, fennec.counter',
        "1 error, 0 warnings.",
      ],
      stderr: [],
    });
  });

  it("checks the current folder by default", async () => {
    expect((await run(["check"], sampleCopy())).code).toBe(EXIT_CODES.ok);
  });

  it("accepts a folder relative to the current folder", async () => {
    const folder = sampleCopy();
    expect((await run(["check", "sample"], join(folder, ".."))).code).toBe(EXIT_CODES.ok);
  });

  it("reports errors with file, line and column, and exits with 1", async () => {
    const folder = sampleCopy();
    editFile(folder, "objects/score-display.object.json", '"Score: 0"', '"Score: 0",');
    expect(await run(["check", folder])).toEqual({
      code: EXIT_CODES.problems,
      stdout: [
        'objects/score-display.object.json:8:3  error  json-syntax  Expected a key in double quotes, found character "}"',
        "1 error, 0 warnings.",
      ],
      stderr: [],
    });
  });

  it("suggests fennec format for fixable problems", async () => {
    const folder = sampleCopy();
    editFile(folder, "fennec.json", '"width": 480', '"width": 480.0');
    expect((await run(["check", folder])).stdout).toEqual([
      "fennec.json:13  error  not-canonical  This file is not in canonical form; first difference at line 13. Run fennec format to fix it",
      "1 error, 0 warnings. Run fennec format to fix the fixable ones.",
    ]);
  });

  it("exits with 0 when there are only warnings", async () => {
    const folder = sampleCopy();
    writeFileSync(join(folder, "objects", "notes.txt"), "todo");
    rmSync(join(folder, ".gitignore"));
    const result = await run(["check", folder]);
    expect(result.code).toBe(EXIT_CODES.ok);
    expect(result.stdout.at(-1)).toBe(
      "0 errors, 2 warnings. Run fennec format to fix the fixable ones.",
    );
  });

  it("reports a file that is not UTF-8", async () => {
    const folder = sampleCopy();
    writeFileSync(join(folder, "objects", "coin.object.json"), Buffer.from([0x7b, 0xff, 0x7d]));
    expect((await run(["check", folder])).stdout).toEqual([
      "objects/coin.object.json  error  unreadable-file  This file is not valid UTF-8 text",
      'objects/coin.object.json:1:2  error  json-syntax  Expected a key in double quotes, found character "�"',
      "2 errors, 0 warnings.",
    ]);
  });

  it("reads the size of images, and never reads other assets", async () => {
    const folder = sampleCopy();
    mkdirSync(join(folder, "assets", "sounds"), { recursive: true });
    writeFileSync(join(folder, "assets", "sounds", "jump.ogg"), Buffer.from([0xff, 0xd8]));
    copyFileSync(
      join(folder, "assets", "sprites", "gem-0.png"),
      join(folder, "assets", "extra.png"),
    );
    expect((await run(["check", folder])).stdout).toContain(
      "assets/extra.png  error  not-canonical  This image has no settings file, assets/extra.png.json. Run fennec format to create it: a plain image with the project's filtering",
    );
    expect((await run(["format", folder])).code).toBe(EXIT_CODES.ok);
    expect((await run(["check", folder])).code).toBe(EXIT_CODES.ok);
    writeFileSync(join(folder, "assets", "extra.png"), Buffer.from([0xff, 0xd8]));
    expect((await run(["check", folder])).stdout).toEqual([
      "assets/extra.png  error  unreadable-file  Fennec cannot read this image's size in its first 64 KiB: it must be a PNG, JPEG or WebP file that gives its size there",
      "1 error, 0 warnings.",
    ]);
  });

  it("checks behaviors, and reports a misspelled built-in behavior type", async () => {
    const folder = sampleCopy();
    editFile(
      folder,
      "objects/player.object.json",
      '"behaviors": []',
      '"behaviors": [{ "name": "Platform", "type": "fennec.platform", "properties": { "gravity": -1 } }, { "name": "Wings", "type": "fennec.wings", "properties": {} }]',
    );
    expect((await run(["check", folder])).stdout).toEqual([
      "objects/player.object.json:2:93  error  invalid-value  behaviors[0].properties.gravity: Expected a number above 0 and at most 100000",
      'objects/player.object.json:2:158  error  invalid-value  behaviors[1].properties: There is no built-in behavior type "fennec.wings". The built-in types are fennec.solid, fennec.eight-direction, fennec.platform',
      "2 errors, 0 warnings.",
    ]);
  });
});

describe("fennec test", () => {
  const SCENE = "4hx2k9q7wm3a";
  const right = (type: "down" | "up") => ({
    code: "ArrowRight",
    device: "keyboard",
    key: "arrowright",
    type,
  });

  /** The sample, with an event sheet that walks the player and one replay without hashes. */
  async function walkingSample(): Promise<string> {
    const folder = sampleCopy();
    // The sample's ScoreDisplay has a community type, which the CLI cannot run.
    editFile(folder, "objects/score-display.object.json", '"example.text"', '"fennec.text"');
    writeFileSync(
      join(folder, "scenes", "level-1", "level-1.events"),
      'event "Walk"\n  when Keyboard.keyHeldByPosition("ArrowRight")\n  do Player.moveBy(1, 0)\n',
    );
    mkdirSync(join(folder, "replays"));
    const replay = {
      seed: 3,
      sceneId: SCENE,
      ticks: 150,
      inputs: [
        { tick: 0, events: [right("down")] },
        { tick: 125, events: [right("up")] },
      ],
      checkpoints: [],
      hash: null,
    };
    writeFileSync(join(folder, "replays", "walk.replay.json"), JSON.stringify(replay));
    expect((await run(["format", folder])).code).toBe(EXIT_CODES.ok);
    return folder;
  }

  it("computes missing hashes with --update, then checks them", async () => {
    const folder = await walkingSample();
    expect(await run(["test", folder])).toEqual({
      code: EXIT_CODES.problems,
      stdout: [
        "no hash  replays/walk.replay.json: run fennec test --update to compute its hashes",
        "1 replay: 0 passed, 1 not.",
      ],
      stderr: [],
    });
    expect(await run(["test", "-u", folder])).toEqual({
      code: EXIT_CODES.ok,
      stdout: [
        "no hash  replays/walk.replay.json: run fennec test --update to compute its hashes",
        "updated  replays/walk.replay.json",
        "1 replay updated.",
      ],
      stderr: [],
    });
    const saved = JSON.parse(readFileSync(join(folder, "replays", "walk.replay.json"), "utf8")) as {
      checkpoints: string[];
      hash: string;
    };
    expect(saved.checkpoints).toHaveLength(2);
    expect(saved.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await run(["test", folder])).toEqual({
      code: EXIT_CODES.ok,
      stdout: ["ok       replays/walk.replay.json", "1 replay: 1 passed, 0 not."],
      stderr: [],
    });
    expect((await run(["check", folder])).code).toBe(EXIT_CODES.ok);
    expect((await run(["test", "--update", folder])).stdout.at(-1)).toBe("0 replays updated.");
  });

  it("says when the game changed, and fails", async () => {
    const folder = await walkingSample();
    await run(["test", "--update", folder]);
    editFile(folder, "scenes/level-1/level-1.events", "moveBy(1, 0)", "moveBy(2, 0)");
    expect(await run(["test", folder])).toMatchObject({
      code: EXIT_CODES.problems,
      stdout: [
        "FAIL     replays/walk.replay.json: the state differs after 60 ticks (1 s)",
        "1 replay: 0 passed, 1 not.",
      ],
    });
    // A change after the last checkpoint is found at the end.
    editFile(folder, "scenes/level-1/level-1.events", "moveBy(2, 0)", "moveBy(1, 0)");
    await run(["test", "--update", folder]);
    editFile(folder, "replays/walk.replay.json", '"tick": 125', '"tick": 135');
    expect((await run(["test", folder])).stdout[0]).toBe(
      "FAIL     replays/walk.replay.json: the state differs after 150 ticks (2.5 s), the last checked",
    );
  });

  it("reports a game that stops with an error", async () => {
    const folder = await walkingSample();
    // Computed: the check finds a wrong name that is written whole.
    editFile(folder, "scenes/level-1/level-1.events", "moveBy(1, 0)", 'playAnimation("f" + "ly")');
    const result = await run(["test", "--update", folder]);
    expect(result.code).toBe(EXIT_CODES.problems);
    expect(result.stdout[0]).toMatch(
      /^error {4}replays\/walk\.replay\.json: the game stopped: .*fly/,
    );
    expect(result.stdout.at(-1)).toBe("0 replays updated; 1 game stopped with an error.");
  });

  it("runs nothing in a project with errors, and passes a project without replays", async () => {
    const folder = sampleCopy();
    expect(await run(["test", folder])).toEqual({
      code: EXIT_CODES.ok,
      stdout: ["No replays to run: record one and put it in replays/."],
      stderr: [],
    });
    editFile(folder, "fennec.json", '"width": 480', '"width": -1');
    const result = await run(["test", folder]);
    expect(result.code).toBe(EXIT_CODES.problems);
    expect(result.stdout.at(-1)).toBe(
      "No replay was run: fix the errors above first, then run fennec test again.",
    );
  });

  it("checks a checkpoint every 60 ticks, as the runtime records them", () => {
    expect(FORMAT_CHECKPOINT_TICKS).toBe(REPLAY_CHECKPOINT_TICKS);
  });
});

describe("fennec format", () => {
  it("changes nothing in a canonical project", async () => {
    const folder = sampleCopy();
    expect(await run(["format", folder])).toEqual({
      code: EXIT_CODES.ok,
      stdout: ["Already in canonical form."],
      stderr: [],
    });
    expect(readFolderFiles(folder)).toEqual(readFixtureProject("sample"));
  });

  it("rewrites files and moves a renamed scene, then the project checks clean", async () => {
    const folder = sampleCopy();
    editFile(folder, "objects/ground.object.json", '"cell": 0', '"cell": 0e0');
    editFile(folder, "scenes/level-1/scene.json", '"Level 1"', '"Forest"');
    const result = await run(["format", folder]);
    expect(result).toEqual({
      code: EXIT_CODES.ok,
      stdout: [
        "wrote    objects/ground.object.json",
        "wrote    scenes/forest/forest.events",
        "wrote    scenes/forest/instances.jsonl",
        "wrote    scenes/forest/scene.json",
        "removed  scenes/level-1/instances.jsonl",
        "removed  scenes/level-1/level-1.events",
        "removed  scenes/level-1/scene.json",
        "Formatted the project: 7 files changed.",
      ],
      stderr: [],
    });
    expect(existsSync(join(folder, "scenes", "level-1"))).toBe(false);
    expect(readFileSync(join(folder, "objects", "ground.object.json"), "utf8")).toContain(
      '"cell": 0,\n',
    );
    expect((await run(["check", folder])).code).toBe(EXIT_CODES.ok);
  });

  it("keeps a scene folder that still holds other files", async () => {
    const folder = sampleCopy();
    writeFileSync(join(folder, "scenes", "level-1", "notes.txt"), "keep me");
    editFile(folder, "scenes/level-1/scene.json", '"Level 1"', '"Forest"');
    const result = await run(["format", folder]);
    expect(result.code).toBe(EXIT_CODES.ok);
    expect(result.stdout).toContain(
      "scenes/level-1/notes.txt  warning  unknown-file  This file is not part of the Fennec project format; Fennec ignores it",
    );
    expect(readFileSync(join(folder, "scenes", "level-1", "notes.txt"), "utf8")).toBe("keep me");
  });

  it("changes nothing when an error cannot be fixed", async () => {
    const folder = sampleCopy();
    editFile(
      folder,
      "scenes/level-1/instances.jsonl",
      '"objectId":"g7r0u6n1d4wv"',
      '"objectId":"000000000000"',
    );
    editFile(folder, "objects/ground.object.json", '"cell": 0', '"cell": 0.0');
    const before = readFolderFiles(folder);
    expect(await run(["format", folder])).toEqual({
      code: EXIT_CODES.problems,
      stdout: [
        'scenes/level-1/instances.jsonl:1:58  error  broken-reference  The instance "1q2w3e4r5t6y" uses the object "000000000000", which does not exist',
        "Nothing was changed: fix the errors above first, then run fennec format again.",
      ],
      stderr: [],
    });
    expect(readFolderFiles(folder)).toEqual(before);
  });

  it("changes nothing when a file is not UTF-8", async () => {
    const folder = sampleCopy();
    writeFileSync(join(folder, "objects", "coin.object.json"), Buffer.from([0xff]));
    expect((await run(["format", folder])).code).toBe(EXIT_CODES.problems);
  });
});

describe("output safety", () => {
  it("escapes control characters in file names, so they cannot fake or hide output", async () => {
    const folder = sampleCopy();
    writeFileSync(join(folder, "objects", "evil\u202etxt.json"), "");
    const result = await run(["check", folder]);
    expect(result.stdout).toContain(
      "objects/evil\\u202etxt.json  warning  unknown-file  This file is not part of the Fennec project format; Fennec ignores it",
    );
  });

  it("escapes control characters in arguments echoed back", async () => {
    expect((await run(["\u001b[2J"])).stderr[0]).toBe('fennec: Unknown command "\\u001b[2J".');
  });

  it("reports a bug with exit code 3 instead of crashing", async () => {
    const stderr: string[] = [];
    const code = await runCli(["check", sampleCopy()], {
      stdout: () => {
        throw new Error("stdout is closed");
      },
      stderr: (line) => stderr.push(line),
      cwd: process.cwd(),
    });
    expect(code).toBe(EXIT_CODES.internal);
    expect(stderr[0]).toBe(
      "fennec: internal error. Please report it at https://github.com/ThFoxY/fennec-wge/issues",
    );
    expect(stderr[1]).toBe("Error: stdout is closed");
  });
});

describe("the fennec executable", () => {
  const bin = fileURLToPath(new URL("./bin.ts", import.meta.url));
  const fennec = (...args: string[]) =>
    spawnSync(process.execPath, ["--conditions=@fennec-wge/source", bin, ...args], {
      encoding: "utf8",
    });

  // Three Node.js processes, each loading the sources: slow on Windows while the pre-push
  // hook runs lint and typecheck beside the tests.
  it("prints to stdout and sets the exit code", { timeout: 30_000 }, () => {
    const folder = sampleCopy();
    expect(fennec("check", folder)).toMatchObject({
      status: 0,
      stdout: "No problems found in 24 files.\n",
    });
    editFile(folder, "fennec.json", '"formatVersion": 1', '"formatVersion": 99');
    const broken = fennec("check", folder);
    expect(broken.status).toBe(EXIT_CODES.problems);
    expect(broken.stdout).toContain("unsupported-version");
    expect(fennec("nope")).toMatchObject({ status: EXIT_CODES.usage, stdout: "" });
  });
});

describe("event sheets", () => {
  const SHEET = join("scenes", "level-1", "level-1.events");

  it("are checked against the project and the built-in plugins, at their line", async () => {
    const folder = sampleCopy();
    writeFileSync(
      join(folder, SHEET),
      'event k3x9w2a7p1qd "Walk"\n  when Keyboard.keyHeldByPosition("ArrowRight")\n  do Player.moveAtSpeed(90, 0)\n  do Player.fly()\n',
    );
    const result = await run(["check", folder]);
    expect(result.code).toBe(EXIT_CODES.problems);
    expect(result.stdout).toEqual([
      'scenes/level-1/level-1.events:4:13  error  event-reference  The object "Player" (fennec.active) has no action named "fly". Its actions: setPosition, moveBy, moveAtSpeed, keepInScene, centerCamera, destroy, playAnimation, setFlipped',
      "1 error, 0 warnings.",
    ]);
    writeFileSync(join(folder, SHEET), "evnt\n");
    expect((await run(["check", folder])).stdout[0]).toBe(
      "scenes/level-1/level-1.events:1:1  error  event-syntax  A line starts with event, section, function, when, or, xor, for, do, return or #. Check the spelling of the first word",
    );
  });

  it("are formatted, and get an ID for each event", async () => {
    const folder = sampleCopy();
    writeFileSync(join(folder, SHEET), 'event   "Start"\n  when Scene.justStarted( )\n');
    expect((await run(["check", folder])).stdout[0]).toBe(
      "scenes/level-1/level-1.events:1  error  not-canonical  This file is not in canonical form; first difference at line 1. Run fennec format to fix it",
    );
    expect((await run(["format", folder])).stdout[0]).toBe(
      "wrote    scenes/level-1/level-1.events",
    );
    expect(readFileSync(join(folder, SHEET), "utf8")).toMatch(
      /^event [0-9a-z]{12} "Start"\n {2}when Scene\.justStarted\(\)\n$/,
    );
    expect((await run(["check", folder])).code).toBe(EXIT_CODES.ok);
  });

  it("checks functions.events once for every scene, and formats it", async () => {
    const folder = sampleCopy();
    const functions = join(folder, "functions.events");
    writeFileSync(functions, "function f( )\n  do g()\n");
    // Reported once, though both scenes may call the shared functions.
    expect((await run(["check", folder])).stdout).toEqual([
      'functions.events:2:6  error  event-reference  There is no function named "g". Built-in functions: str, floor, round, abs, min, max, random; event functions: f',
      "1 error, 0 warnings.",
    ]);
    writeFileSync(functions, "function f( )\n  do f()\n");
    expect((await run(["format", folder])).stdout[0]).toBe("wrote    functions.events");
    expect(readFileSync(functions, "utf8")).toBe("function f()\n  do f()\n");
    expect((await run(["check", folder])).code).toBe(EXIT_CODES.ok);
  });
});

describe("fennec format on real file systems", () => {
  it("renames files and folders whose name changes only by case, without losing them", async () => {
    const folder = sampleCopy();
    const objects = join(folder, "objects");
    const scenes = join(folder, "scenes");
    renameSync(join(objects, "player.object.json"), join(objects, "Player.object.json"));
    renameSync(join(scenes, "level-1"), join(scenes, "Level-1"));
    const result = await run(["format", folder]);
    expect(result.code).toBe(EXIT_CODES.ok);
    expect(readdirSync(objects)).toContain("player.object.json");
    expect(readdirSync(objects)).not.toContain("Player.object.json");
    expect(readdirSync(scenes).sort()).toEqual(["game-over", "level-1"]);
    expect(readFolderFiles(folder)).toEqual(readFixtureProject("sample"));
    expect((await run(["check", folder])).code).toBe(EXIT_CODES.ok);
  });

  it("ignores a top-level folder whose name differs only by case, on every OS", async () => {
    const folder = sampleCopy();
    renameSync(join(folder, "objects"), join(folder, "Objects"));
    const result = await run(["check", folder]);
    expect(result.code).toBe(EXIT_CODES.problems);
    expect(result.stdout[0]).toBe(
      "Objects  warning  unknown-file  Fennec ignores this; rename it to objects (names are case-sensitive)",
    );
  });

  it("exits with 2 when a file cannot be written", async () => {
    const folder = sampleCopy();
    rmSync(join(folder, ".gitignore"));
    mkdirSync(join(folder, ".gitignore"));
    const result = await run(["format", folder]);
    expect(result.code).toBe(EXIT_CODES.usage);
    expect(result.stderr).toEqual(["fennec: Cannot write .gitignore: it is not a regular file"]);
    expect(readFileSync(join(folder, "fennec.json"), "utf8")).toBe(
      readFixtureProject("sample").get("fennec.json"),
    );
  });

  it("formats a project that has only warnings from reading it", async () => {
    const folder = sampleCopy();
    mkdirSync(join(folder, "scenes", "level-1", "backup"));
    editFile(folder, "objects/ground.object.json", '"cell": 0', '"cell": 0.0');
    const result = await run(["format", folder]);
    expect(result.code).toBe(EXIT_CODES.ok);
    expect(result.stdout).toEqual([
      "wrote    objects/ground.object.json",
      "scenes/level-1/backup  warning  unknown-file  This is not part of the Fennec project format; Fennec ignores it and what it holds",
      "Formatted the project: 1 file changed.",
    ]);
  });

  it("never reads or writes through a symbolic link", async ({ skip }) => {
    const folder = sampleCopy();
    const outside = join(folder, "..", "outside.json");
    writeFileSync(outside, "secret");
    try {
      symlinkSync(outside, join(folder, "objects", "player.object.json.link"), "file");
    } catch {
      skip("This system does not allow creating symbolic links.");
    }
    rmSync(join(folder, "objects", "player.object.json"));
    renameSync(
      join(folder, "objects", "player.object.json.link"),
      join(folder, "objects", "player.object.json"),
    );
    const check = await run(["check", folder]);
    expect(check.code).toBe(EXIT_CODES.problems);
    expect(check.stdout).toContain(
      "objects/player.object.json  error  unreadable-file  This is a symbolic link; Fennec does not follow links inside a project",
    );
    expect((await run(["format", folder])).code).toBe(EXIT_CODES.problems);
    expect(readFileSync(outside, "utf8")).toBe("secret");
  });
});
