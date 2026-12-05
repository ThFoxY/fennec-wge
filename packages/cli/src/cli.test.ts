import { spawnSync } from "node:child_process";
import {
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
function run(args: readonly string[], cwd = process.cwd()) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const code = runCli(args, {
    stdout: (line) => stdout.push(line),
    stderr: (line) => stderr.push(line),
    cwd,
  });
  return { code, stdout, stderr };
}

describe("usage", () => {
  it.each([["--help"], ["-h"], ["check", "--help"]])("prints help for %s", (...args) => {
    expect(run(args)).toEqual({ code: EXIT_CODES.ok, stdout: [HELP], stderr: [] });
  });

  it("prints the version of the package", () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as {
      version: string;
    };
    expect(run(["--version"]).stdout).toEqual([manifest.version]);
    expect(run(["-v"]).code).toBe(EXIT_CODES.ok);
  });

  it.each([
    [[], "fennec: Missing command."],
    [["build"], 'fennec: Unknown command "build".'],
    [["check", "a", "b"], "fennec: Too many arguments: b."],
    [["check", "--fix"], "fennec: Unknown option '--fix'"],
  ])("rejects %j with exit code 2", (args, message) => {
    const result = run(args);
    expect(result.code).toBe(EXIT_CODES.usage);
    expect(result.stdout).toEqual([]);
    expect(result.stderr[0]).toContain(message);
    expect(result.stderr[1]).toBe("Run fennec --help for usage.");
  });

  it.each(["check", "format"])("%s refuses a folder that is not a project", (command) => {
    const empty = mkdtempSync(join(tmpdir(), "fennec-"));
    temporaryFolders.push(empty);
    expect(run([command, empty])).toMatchObject({
      code: EXIT_CODES.usage,
      stderr: [expect.stringContaining("has no fennec.json, so it is not a Fennec project")],
    });
    expect(run([command, join(empty, "missing")])).toMatchObject({
      code: EXIT_CODES.usage,
      stderr: [expect.stringContaining("is not a folder")],
    });
  });

  it("names the folder as typed, never as an absolute path", () => {
    const parent = mkdtempSync(join(tmpdir(), "fennec-"));
    temporaryFolders.push(parent);
    expect(run(["check", "missing"], parent).stderr).toEqual(["fennec: missing is not a folder"]);
    expect(run(["check"], parent).stderr).toEqual([
      "fennec: . has no fennec.json, so it is not a Fennec project",
    ]);
  });
});

describe("fennec check", () => {
  it("finds no problem in the sample project", () => {
    expect(run(["check", sampleCopy()])).toEqual({
      code: EXIT_CODES.ok,
      stdout: ["No problems found in 12 files."],
      stderr: [],
    });
  });

  it("checks the current folder by default", () => {
    expect(run(["check"], sampleCopy()).code).toBe(EXIT_CODES.ok);
  });

  it("accepts a folder relative to the current folder", () => {
    const folder = sampleCopy();
    expect(run(["check", "sample"], join(folder, "..")).code).toBe(EXIT_CODES.ok);
  });

  it("reports errors with file, line and column, and exits with 1", () => {
    const folder = sampleCopy();
    editFile(folder, "objects/coin.object.json", '"value": 10', '"value": 10,');
    expect(run(["check", folder])).toEqual({
      code: EXIT_CODES.problems,
      stdout: [
        'objects/coin.object.json:7:3  error  json-syntax  Expected a key in double quotes, found character "}"',
        "1 error, 0 warnings.",
      ],
      stderr: [],
    });
  });

  it("suggests fennec format for fixable problems", () => {
    const folder = sampleCopy();
    editFile(folder, "fennec.json", '"width": 480', '"width": 480.0');
    expect(run(["check", folder]).stdout).toEqual([
      "fennec.json:7  error  not-canonical  This file is not in canonical form; first difference at line 7. Run fennec format to fix it",
      "1 error, 0 warnings. Run fennec format to fix the fixable ones.",
    ]);
  });

  it("exits with 0 when there are only warnings", () => {
    const folder = sampleCopy();
    writeFileSync(join(folder, "objects", "notes.txt"), "todo");
    rmSync(join(folder, ".gitignore"));
    const result = run(["check", folder]);
    expect(result.code).toBe(EXIT_CODES.ok);
    expect(result.stdout.at(-1)).toBe(
      "0 errors, 2 warnings. Run fennec format to fix the fixable ones.",
    );
  });

  it("reports a file that is not UTF-8", () => {
    const folder = sampleCopy();
    writeFileSync(join(folder, "objects", "coin.object.json"), Buffer.from([0x7b, 0xff, 0x7d]));
    expect(run(["check", folder]).stdout).toEqual([
      "objects/coin.object.json  error  unreadable-file  This file is not valid UTF-8 text",
      'objects/coin.object.json:1:2  error  json-syntax  Expected a key in double quotes, found character "�"',
      "2 errors, 0 warnings.",
    ]);
  });

  it("does not read assets or other files outside the project folders", () => {
    const folder = sampleCopy();
    mkdirSync(join(folder, "assets"));
    writeFileSync(join(folder, "assets", "player.png"), Buffer.from([0xff, 0xd8]));
    expect(run(["check", folder]).code).toBe(EXIT_CODES.ok);
  });
});

describe("fennec format", () => {
  it("changes nothing in a canonical project", () => {
    const folder = sampleCopy();
    expect(run(["format", folder])).toEqual({
      code: EXIT_CODES.ok,
      stdout: ["Already in canonical form."],
      stderr: [],
    });
    expect(readFolderFiles(folder)).toEqual(readFixtureProject("sample"));
  });

  it("rewrites files and moves a renamed scene, then the project checks clean", () => {
    const folder = sampleCopy();
    editFile(folder, "objects/player.object.json", '"speed": 120', '"speed": 1.2e2');
    editFile(folder, "scenes/level-1/scene.json", '"Level 1"', '"Forest"');
    const result = run(["format", folder]);
    expect(result).toEqual({
      code: EXIT_CODES.ok,
      stdout: [
        "wrote    objects/player.object.json",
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
    expect(readFileSync(join(folder, "objects", "player.object.json"), "utf8")).toContain(
      '"speed": 120\n',
    );
    expect(run(["check", folder]).code).toBe(EXIT_CODES.ok);
  });

  it("keeps a scene folder that still holds other files", () => {
    const folder = sampleCopy();
    writeFileSync(join(folder, "scenes", "level-1", "notes.txt"), "keep me");
    editFile(folder, "scenes/level-1/scene.json", '"Level 1"', '"Forest"');
    const result = run(["format", folder]);
    expect(result.code).toBe(EXIT_CODES.ok);
    expect(result.stdout).toContain(
      "scenes/level-1/notes.txt  warning  unknown-file  This file is not part of the Fennec project format; Fennec ignores it",
    );
    expect(readFileSync(join(folder, "scenes", "level-1", "notes.txt"), "utf8")).toBe("keep me");
  });

  it("changes nothing when an error cannot be fixed", () => {
    const folder = sampleCopy();
    editFile(folder, "fennec.json", '"4hx2k9q7wm3a"', '"000000000000"');
    editFile(folder, "objects/player.object.json", '"speed": 120', '"speed": 120.0');
    const before = readFolderFiles(folder);
    expect(run(["format", folder])).toEqual({
      code: EXIT_CODES.problems,
      stdout: [
        'fennec.json:9:19  error  broken-reference  The start scene "000000000000" does not exist',
        "Nothing was changed: fix the errors above first, then run fennec format again.",
      ],
      stderr: [],
    });
    expect(readFolderFiles(folder)).toEqual(before);
  });

  it("changes nothing when a file is not UTF-8", () => {
    const folder = sampleCopy();
    writeFileSync(join(folder, "objects", "coin.object.json"), Buffer.from([0xff]));
    expect(run(["format", folder]).code).toBe(EXIT_CODES.problems);
  });
});

describe("output safety", () => {
  it("escapes control characters in file names, so they cannot fake or hide output", () => {
    const folder = sampleCopy();
    writeFileSync(join(folder, "objects", "evil\u202etxt.json"), "");
    const result = run(["check", folder]);
    expect(result.stdout).toContain(
      "objects/evil\\u202etxt.json  warning  unknown-file  This file is not part of the Fennec project format; Fennec ignores it",
    );
  });

  it("escapes control characters in arguments echoed back", () => {
    expect(run(["\u001b[2J"]).stderr[0]).toBe('fennec: Unknown command "\\u001b[2J".');
  });

  it("reports a bug with exit code 3 instead of crashing", () => {
    const stderr: string[] = [];
    const code = runCli(["check", sampleCopy()], {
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

  it("prints to stdout and sets the exit code", () => {
    const folder = sampleCopy();
    expect(fennec("check", folder)).toMatchObject({
      status: 0,
      stdout: "No problems found in 12 files.\n",
    });
    editFile(folder, "fennec.json", '"formatVersion": 1', '"formatVersion": 99');
    const broken = fennec("check", folder);
    expect(broken.status).toBe(EXIT_CODES.problems);
    expect(broken.stdout).toContain("unsupported-version");
    expect(fennec("nope")).toMatchObject({ status: EXIT_CODES.usage, stdout: "" });
  });
});

describe("fennec format on real file systems", () => {
  it("renames files and folders whose name changes only by case, without losing them", () => {
    const folder = sampleCopy();
    const objects = join(folder, "objects");
    const scenes = join(folder, "scenes");
    renameSync(join(objects, "player.object.json"), join(objects, "Player.object.json"));
    renameSync(join(scenes, "level-1"), join(scenes, "Level-1"));
    const result = run(["format", folder]);
    expect(result.code).toBe(EXIT_CODES.ok);
    expect(readdirSync(objects)).toContain("player.object.json");
    expect(readdirSync(objects)).not.toContain("Player.object.json");
    expect(readdirSync(scenes).sort()).toEqual(["game-over", "level-1"]);
    expect(readFolderFiles(folder)).toEqual(readFixtureProject("sample"));
    expect(run(["check", folder]).code).toBe(EXIT_CODES.ok);
  });

  it("ignores a top-level folder whose name differs only by case, on every OS", () => {
    const folder = sampleCopy();
    renameSync(join(folder, "objects"), join(folder, "Objects"));
    const result = run(["check", folder]);
    expect(result.code).toBe(EXIT_CODES.problems);
    expect(result.stdout[0]).toBe(
      "Objects  warning  unknown-file  Fennec ignores this; rename it to objects (names are case-sensitive)",
    );
  });

  it("exits with 2 when a file cannot be written", () => {
    const folder = sampleCopy();
    rmSync(join(folder, ".gitignore"));
    mkdirSync(join(folder, ".gitignore"));
    const result = run(["format", folder]);
    expect(result.code).toBe(EXIT_CODES.usage);
    expect(result.stderr).toEqual(["fennec: Cannot write .gitignore: it is not a regular file"]);
    expect(readFileSync(join(folder, "fennec.json"), "utf8")).toBe(
      readFixtureProject("sample").get("fennec.json"),
    );
  });

  it("formats a project that has only warnings from reading it", () => {
    const folder = sampleCopy();
    mkdirSync(join(folder, "scenes", "level-1", "backup"));
    editFile(folder, "objects/player.object.json", '"speed": 120', '"speed": 120.0');
    const result = run(["format", folder]);
    expect(result.code).toBe(EXIT_CODES.ok);
    expect(result.stdout).toEqual([
      "wrote    objects/player.object.json",
      "scenes/level-1/backup  warning  unknown-file  This is not part of the Fennec project format; Fennec ignores it and what it holds",
      "Formatted the project: 1 file changed.",
    ]);
  });

  it("never reads or writes through a symbolic link", ({ skip }) => {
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
    const check = run(["check", folder]);
    expect(check.code).toBe(EXIT_CODES.problems);
    expect(check.stdout).toContain(
      "objects/player.object.json  error  unreadable-file  This is a symbolic link; Fennec does not follow links inside a project",
    );
    expect(run(["format", folder]).code).toBe(EXIT_CODES.problems);
    expect(readFileSync(outside, "utf8")).toBe("secret");
  });
});
