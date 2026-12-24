import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { IMAGE_HEADER_BYTES } from "@fennec-wge/format";
import { copyFixtureProject, readFixtureProject } from "@fennec-wge/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { ProjectFolderError } from "./file-system.ts";
import { DEFAULT_READ_LIMITS, MAX_ASSET_LEVELS } from "./project-rules.ts";
import { readProjectFolder } from "./read-project-folder.ts";

const temporaryFolders: string[] = [];

afterEach(() => {
  for (const folder of temporaryFolders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function temporaryFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "fennec-"));
  temporaryFolders.push(folder);
  return folder;
}

/** A fresh copy of the sample project. */
function sampleCopy(): string {
  const folder = join(temporaryFolder(), "sample");
  copyFixtureProject("sample", folder);
  return folder;
}

/**
 * Links a folder to another one. A junction on Windows, which needs no special rights;
 * a symbolic link elsewhere. Returns false if this system refuses.
 */
function linkFolder(target: string, path: string): boolean {
  try {
    symlinkSync(target, path, "junction");
    return true;
  } catch {
    return false;
  }
}

function codes(problems: readonly { code: string; file: string }[]): string[] {
  return problems.map((problem) => `${problem.file} ${problem.code}`);
}

describe("readProjectFolder", () => {
  it("reads every project file of the sample", () => {
    const read = readProjectFolder(sampleCopy());
    expect(read.files).toEqual(readFixtureProject("sample"));
    expect(read.problems).toEqual([]);
  });

  it("refuses a missing folder, a file, and a folder without fennec.json", () => {
    const folder = temporaryFolder();
    writeFileSync(join(folder, "file.txt"), "");
    mkdirSync(join(folder, "empty"));
    mkdirSync(join(folder, "folder-manifest", "fennec.json"), { recursive: true });
    expect(() => readProjectFolder(join(folder, "missing"))).toThrow(/is not a folder$/);
    expect(() => readProjectFolder(join(folder, "file.txt"))).toThrow(/is not a folder$/);
    expect(() => readProjectFolder(join(folder, "empty"))).toThrow(/has no fennec\.json/);
    expect(() => readProjectFolder(join(folder, "folder-manifest"))).toThrow(/has no fennec\.json/);
  });

  it("lists files the format does not use without reading them", () => {
    const folder = sampleCopy();
    writeFileSync(join(folder, "objects", "notes.txt"), Buffer.from([0xff, 0xfe]));
    const read = readProjectFolder(folder);
    expect(read.files.get("objects/notes.txt")).toBe("");
    expect(read.problems).toEqual([]);
  });

  it("reads only the head of images, reads their settings, and skips other assets", () => {
    const folder = sampleCopy();
    mkdirSync(join(folder, "assets", "sounds"), { recursive: true });
    writeFileSync(join(folder, "assets", "sounds", "jump.ogg"), Buffer.from([0xff]));
    writeFileSync(join(folder, "assets", "extra.png"), Buffer.from([0x89, 0x50, 0xff]));
    writeFileSync(join(folder, "assets", "extra.png.json"), "{}");
    const read = readProjectFolder(folder);
    expect(read.files.get("assets/extra.png")).toBe("");
    expect(read.files.get("assets/extra.png.json")).toBe("{}");
    expect(read.files.has("assets/sounds/jump.ogg")).toBe(false);
    expect([...(read.imageHeaders.get("assets/extra.png") ?? [])]).toEqual([0x89, 0x50, 0xff]);
    expect(read.problems).toEqual([]);
  });

  it("reads the first 64 KiB of a large image, within the size limits", () => {
    const folder = sampleCopy();
    writeFileSync(join(folder, "assets", "big.png"), Buffer.alloc(IMAGE_HEADER_BYTES + 10, 7));
    writeFileSync(join(folder, "assets", "big.png.json"), "{}");
    // The image is larger than the largest file allowed: only its head counts.
    const limits = { ...DEFAULT_READ_LIMITS, maxFileSize: IMAGE_HEADER_BYTES };
    expect(readProjectFolder(folder, { limits }).imageHeaders.get("assets/big.png")?.length).toBe(
      IMAGE_HEADER_BYTES,
    );
  });

  it("reads 16 folder levels of assets/, counting assets/ itself, no further", () => {
    const folder = sampleCopy();
    const levels = Array.from({ length: MAX_ASSET_LEVELS }, (_, index) => `l${index}`);
    mkdirSync(join(folder, "assets", ...levels, "deeper"), { recursive: true });
    writeFileSync(join(folder, "assets", ...levels, "too-deep.png"), "");
    writeFileSync(join(folder, "assets", ...levels.slice(0, -1), "deep.png"), "");
    const read = readProjectFolder(folder);
    expect(read.files.has(["assets", ...levels, "too-deep.png"].join("/"))).toBe(false);
    expect(read.files.has(["assets", ...levels.slice(0, -1), "deep.png"].join("/"))).toBe(true);
    expect(codes(read.problems)).toEqual([`assets/${levels.join("/")} unknown-file`]);
  });

  it("does not go deeper than the format, and reports the folder it skips", () => {
    const folder = sampleCopy();
    mkdirSync(join(folder, "scenes", "level-1", "backup", "deeper"), { recursive: true });
    writeFileSync(join(folder, "scenes", "level-1", "backup", "scene.json"), "{}");
    mkdirSync(join(folder, "objects", "old"));
    const read = readProjectFolder(folder);
    expect(codes(read.problems)).toEqual([
      "objects/old unknown-file",
      "scenes/level-1/backup unknown-file",
    ]);
    expect([...read.files.keys()].filter((path) => path.includes("backup"))).toEqual([]);
  });

  it("never follows a link to a folder outside the project", ({ skip }) => {
    const folder = sampleCopy();
    const outside = join(folder, "..", "outside");
    mkdirSync(outside);
    writeFileSync(join(outside, "secret.object.json"), "secret");
    if (!linkFolder(outside, join(folder, "scenes", "linked"))) skip("No links on this system.");
    const read = readProjectFolder(folder);
    expect(codes(read.problems)).toEqual(["scenes/linked unreadable-file"]);
    expect([...read.files.values()]).not.toContain("secret");
  });

  it("stops on a link that loops back into the project", ({ skip }) => {
    const folder = sampleCopy();
    const loop = join(folder, "scenes", "level-1", "loop");
    if (!linkFolder(join(folder, "scenes"), loop)) skip("No links on this system.");
    const read = readProjectFolder(folder);
    expect(codes(read.problems)).toEqual(["scenes/level-1/loop unreadable-file"]);
  });

  it("stops past the entry limit", () => {
    const folder = sampleCopy();
    expect(() =>
      readProjectFolder(folder, { limits: { ...DEFAULT_READ_LIMITS, maxEntries: 5 } }),
    ).toThrow(/more than 5 files and folders/);
  });

  it("refuses a file larger than the file limit", () => {
    const folder = sampleCopy();
    const limits = { ...DEFAULT_READ_LIMITS, maxFileSize: 100 };
    expect(() => readProjectFolder(folder, { limits })).toThrow(ProjectFolderError);
    expect(() => readProjectFolder(folder, { limits })).toThrow(
      /^Cannot read \.gitattributes: it is larger than 100 bytes, the limit for a project file$/,
    );
  });

  it("refuses a project whose files are larger than the total limit", () => {
    const folder = sampleCopy();
    expect(() =>
      readProjectFolder(folder, { limits: { ...DEFAULT_READ_LIMITS, maxTotalSize: 1000 } }),
    ).toThrow(/the project files are larger than 1000 bytes in all$/);
  });
});
