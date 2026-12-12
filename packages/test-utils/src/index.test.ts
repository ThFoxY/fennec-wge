import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  copyFixtureProject,
  FIXTURE_PROJECTS,
  fixtureProjectPath,
  readFixtureProject,
  readFolderFiles,
} from "./index.ts";

const temporaryFolders: string[] = [];

function temporaryFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "fennec-"));
  temporaryFolders.push(folder);
  return folder;
}

afterEach(() => {
  for (const folder of temporaryFolders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

describe("fixture projects", () => {
  it.each(FIXTURE_PROJECTS)("%s has a manifest", (name) => {
    expect(existsSync(join(fixtureProjectPath(name), "fennec.json"))).toBe(true);
  });
});

describe("readFixtureProject", () => {
  it("reads every file by relative path with / separators, sorted", () => {
    const files = readFixtureProject("sample");
    expect([...files.keys()]).toEqual([
      ".gitattributes",
      ".gitignore",
      "assets/sprites/fennec.png",
      "assets/sprites/fennec.png.json",
      "assets/sprites/gem-0.png",
      "assets/sprites/gem-0.png.json",
      "assets/sprites/gem-1.png",
      "assets/sprites/gem-1.png.json",
      "assets/sprites/gem-2.png",
      "assets/sprites/gem-2.png.json",
      "assets/sprites/gem-3.png",
      "assets/sprites/gem-3.png.json",
      "assets/tiles/desert.png",
      "assets/tiles/desert.png.json",
      "fennec.json",
      "objects/coin.object.json",
      "objects/ground.object.json",
      "objects/player.object.json",
      "objects/score-display.object.json",
      "scenes/game-over/instances.jsonl",
      "scenes/game-over/scene.json",
      "scenes/level-1/instances.jsonl",
      "scenes/level-1/level-1.events",
      "scenes/level-1/scene.json",
    ]);
    expect(files.get("scenes/game-over/instances.jsonl")).toBe("");
    expect(files.get("assets/sprites/fennec.png")).toBe("");
  });

  it("gives LF line endings whatever the OS", () => {
    for (const text of readFixtureProject("sample").values()) expect(text).not.toContain("\r");
  });
});

describe("copyFixtureProject", () => {
  it("copies the whole project into a folder", () => {
    const target = join(temporaryFolder(), "copy");
    copyFixtureProject("sample", target);
    expect(readFolderFiles(target)).toEqual(readFixtureProject("sample"));
    expect(readFileSync(join(target, "fennec.json"), "utf8")).toContain('"formatVersion": 1');
  });
});
