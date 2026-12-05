import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFolderFiles } from "@fennec-wge/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyChanges } from "./apply-changes.ts";
import { ProjectFolderError } from "./file-system.ts";

/** Makes `renameSync` or `rmSync` fail when a test asks, to check how failures are handled. */
const failures = vi.hoisted(() => ({
  rename: undefined as ((from: string, to: string) => boolean) | undefined,
  remove: undefined as ((path: string) => boolean) | undefined,
}));

/** A system error such as Node.js throws. */
function busy(): Error {
  return Object.assign(new Error("EBUSY: resource busy"), { code: "EBUSY" });
}

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    renameSync: (from: fs.PathLike, to: fs.PathLike) => {
      if (failures.rename?.(String(from), String(to)) === true) throw busy();
      actual.renameSync(from, to);
    },
    rmSync: (path: fs.PathLike, options?: fs.RmOptions) => {
      if (failures.remove?.(String(path)) === true) throw busy();
      actual.rmSync(path, options);
    },
  };
});

const { linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } = fs;
const temporaryFolders: string[] = [];

afterEach(() => {
  failures.rename = undefined;
  failures.remove = undefined;
  for (const folder of temporaryFolders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function temporaryFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "fennec-"));
  temporaryFolders.push(folder);
  return folder;
}

/** A small project folder: one object, one scene. */
function smallProject(): string {
  const folder = temporaryFolder();
  mkdirSync(join(folder, "objects"));
  mkdirSync(join(folder, "scenes", "old"), { recursive: true });
  writeFileSync(join(folder, "fennec.json"), "manifest");
  writeFileSync(join(folder, "objects", "a.object.json"), "old a");
  writeFileSync(join(folder, "scenes", "old", "scene.json"), "old scene");
  return folder;
}

/** Replaces object a, and moves the scene from scenes/old to scenes/new. */
const CHANGES = {
  write: new Map([
    ["objects/a.object.json", "new a"],
    ["scenes/new/scene.json", "new scene"],
  ]),
  remove: ["scenes/old/scene.json"],
};

/** The Fennec work folders left in .fennec/. */
function workFolders(folder: string): string[] {
  return fs.existsSync(join(folder, ".fennec")) ? readdirSync(join(folder, ".fennec")) : [];
}

describe("applyChanges", () => {
  it("writes, replaces and removes files, then deletes its work folder", () => {
    const folder = smallProject();
    applyChanges(folder, CHANGES);
    expect(readFolderFiles(folder)).toEqual(
      new Map([
        ["fennec.json", "manifest"],
        ["objects/a.object.json", "new a"],
        ["scenes/new/scene.json", "new scene"],
      ]),
    );
    expect(readdirSync(join(folder, "scenes"))).toEqual(["new"]);
    expect(workFolders(folder)).toEqual([]);
  });

  it("does nothing, and creates nothing, when there is no change", () => {
    const folder = smallProject();
    applyChanges(folder, { write: new Map(), remove: [] });
    expect(fs.existsSync(join(folder, ".fennec"))).toBe(false);
  });

  it("refuses to write outside the project folder", () => {
    const folder = temporaryFolder();
    expect(() =>
      applyChanges(folder, { write: new Map([["../escape.txt", "x"]]), remove: [] }),
    ).toThrow(/outside the project folder/);
  });

  it("checks every path before changing anything", () => {
    const folder = smallProject();
    const before = readFolderFiles(folder);
    expect(() => applyChanges(folder, { ...CHANGES, remove: ["../outside.json"] })).toThrow(
      ProjectFolderError,
    );
    expect(readFolderFiles(folder)).toEqual(before);
    expect(fs.existsSync(join(folder, ".fennec"))).toBe(false);
  });

  it("refuses a .fennec that is not a folder", () => {
    const folder = smallProject();
    writeFileSync(join(folder, ".fennec"), "");
    expect(() => applyChanges(folder, CHANGES)).toThrow(
      /^Cannot use \.fennec: it must be a folder/,
    );
    expect(readFileSync(join(folder, "objects", "a.object.json"), "utf8")).toBe("old a");
  });

  it("replaces a file instead of writing through it, so its hard links keep their text", () => {
    const folder = smallProject();
    const outside = join(temporaryFolder(), "outside.txt");
    rmSync(join(folder, "objects", "a.object.json"));
    writeFileSync(outside, "outside");
    linkSync(outside, join(folder, "objects", "a.object.json"));
    applyChanges(folder, CHANGES);
    expect(readFileSync(join(folder, "objects", "a.object.json"), "utf8")).toBe("new a");
    expect(readFileSync(outside, "utf8")).toBe("outside");
  });

  it("renames a folder whose name differs only by case, with the files it still holds", () => {
    const folder = temporaryFolder();
    mkdirSync(join(folder, "scenes", "Level-1"), { recursive: true });
    writeFileSync(join(folder, "scenes", "Level-1", "scene.json"), "old");
    writeFileSync(join(folder, "scenes", "Level-1", "notes.txt"), "keep me");
    applyChanges(folder, {
      write: new Map([["scenes/level-1/scene.json", "new"]]),
      remove: ["scenes/Level-1/scene.json"],
    });
    expect(readdirSync(join(folder, "scenes"))).toEqual(["level-1"]);
    expect(readFolderFiles(folder)).toEqual(
      new Map([
        ["scenes/level-1/notes.txt", "keep me"],
        ["scenes/level-1/scene.json", "new"],
      ]),
    );
  });
});

describe("applyChanges when the disk refuses a step", () => {
  it("reports a work folder it cannot delete as a warning, since every change was made", () => {
    const folder = smallProject();
    failures.remove = (path) => path.includes(".fennec");
    const result = applyChanges(folder, CHANGES);
    expect(result.warnings).toEqual([
      expect.stringMatching(
        /^Cannot delete \.fennec\/format-\w+: it is in use by another program\. Every change was made; delete that folder yourself \(Git ignores it\)$/,
      ),
    ]);
    expect(readFileSync(join(folder, "scenes", "new", "scene.json"), "utf8")).toBe("new scene");
  });

  it("undoes every step done, and says nothing was changed", () => {
    const folder = smallProject();
    const before = readFolderFiles(folder);
    failures.rename = (_from, to) => to === join(folder, "scenes", "new", "scene.json");
    expect(() => applyChanges(folder, CHANGES)).toThrow(
      /^Cannot write scenes\/new\/scene\.json: it is in use by another program\. Nothing was changed$/,
    );
    expect(readFolderFiles(folder)).toEqual(before);
    expect(readdirSync(join(folder, "scenes"))).toEqual(["old"]);
    expect(workFolders(folder)).toEqual([]);
  });

  it("undoes a folder renamed for its case", () => {
    const folder = temporaryFolder();
    mkdirSync(join(folder, "scenes", "Level-1"), { recursive: true });
    writeFileSync(join(folder, "scenes", "Level-1", "notes.txt"), "keep me");
    failures.rename = (_from, to) => to.endsWith("scene.json");
    expect(() =>
      applyChanges(folder, { write: new Map([["scenes/level-1/scene.json", "new"]]), remove: [] }),
    ).toThrow(/Nothing was changed$/);
    expect(readdirSync(join(folder, "scenes"))).toEqual(["Level-1"]);
  });

  it("keeps the previous files in the work folder when undoing fails too", () => {
    const folder = smallProject();
    failures.rename = (_from, to) =>
      to === join(folder, "scenes", "new", "scene.json") ||
      to === join(folder, "scenes", "old", "scene.json");
    expect(() => applyChanges(folder, CHANGES)).toThrow(
      /Fennec could not undo every change: the previous files are in \.fennec\/format-\w+\/old\/$/,
    );
    const [work] = workFolders(folder);
    expect(
      readFileSync(
        join(folder, ".fennec", work ?? "", "old", "scenes", "old", "scene.json"),
        "utf8",
      ),
    ).toBe("old scene");
  });

  it("throws a bug unchanged after undoing", () => {
    const folder = smallProject();
    const before = readFolderFiles(folder);
    failures.rename = (_from, to) => {
      if (to === join(folder, "scenes", "new", "scene.json")) throw new TypeError("bug");
      return false;
    };
    expect(() => applyChanges(folder, CHANGES)).toThrow(TypeError);
    expect(readFolderFiles(folder)).toEqual(before);
  });
});
