import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import * as disk from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_IMAGE_SETTINGS } from "@fennec-wge/format";
import { copyFixtureProject } from "@fennec-wge/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDesktopFolder, desktopFolder } from "./desktop-folder.ts";
import { folderLocation, folderStorage } from "./folder-storage.ts";
import { openProject, saveProject, setImage } from "./open-project.ts";

// Tauri's file plugin, played by Node.js on a real folder. Like the plugin, it rejects with
// the text of the error.
const failing = vi.hoisted(() => ({ rename: false }));
vi.mock("@tauri-apps/plugin-fs", () => {
  const text = <A extends unknown[], T>(call: (...args: A) => Promise<T>) => {
    return (...args: A) =>
      call(...args).catch((error: Error) => {
        throw error.message;
      });
  };
  return {
    lstat: text(async (path: string) => ({ size: (await disk.lstat(path)).size })),
    mkdir: text((path: string, options: { recursive: boolean }) => disk.mkdir(path, options)),
    readDir: text(async (path: string) =>
      (await disk.readdir(path, { withFileTypes: true })).map((entry) => ({
        name: entry.name,
        isDirectory: entry.isDirectory(),
        isFile: entry.isFile(),
        isSymlink: entry.isSymbolicLink(),
      })),
    ),
    readFile: text((path: string) => disk.readFile(path)),
    remove: text((path: string) => disk.rm(path)),
    rename: text((from: string, to: string) =>
      failing.rename ? Promise.reject(new Error("the disk is full")) : disk.rename(from, to),
    ),
    writeFile: text((path: string, bytes: Uint8Array, options?: { createNew: boolean }) =>
      disk.writeFile(path, bytes, { flag: options?.createNew ? "wx" : "w" }),
    ),
  };
});

let folder: string;
beforeEach(() => {
  failing.rename = false;
  folder = mkdtempSync(join(tmpdir(), "fennec-"));
  copyFixtureProject("sample", folder);
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

describe("desktopFolder", () => {
  it("names the folder on every system", () => {
    expect(desktopFolder("C:\\Games\\my-game").name).toBe("my-game");
    expect(desktopFolder("/home/me/my-game/").name).toBe("my-game");
  });

  it("opens a project, imports an image in a new folder and saves it", async () => {
    const png = readFileSync(join(folder, "assets/sprites/gem-0.png"));
    const open = await openProject(folderStorage(desktopFolder(folder)));
    expect(open.problems).toEqual([]);
    const image = new Blob([new Uint8Array(png)]);
    const edited = await setImage(open, "assets/new/hero.png", image, DEFAULT_IMAGE_SETTINGS);
    const saved = await saveProject(edited);
    expect(saved.problems).toEqual([]);
    expect(readFileSync(join(folder, "assets/new/hero.png")).equals(png)).toBe(true);
    expect(readdirSync(join(folder, ".fennec"))).toEqual([]);
  });

  it("keeps the old file when the new one cannot take its place", async () => {
    const access = desktopFolder(folder);
    const before = readFileSync(join(folder, "fennec.json"), "utf8");
    failing.rename = true;
    const storage = folderStorage(access);
    const change = { write: new Map([["fennec.json", new Blob(["new"])]]), remove: [] };
    await expect(storage.apply(change)).rejects.toThrow(
      "Cannot write fennec.json: the disk is full",
    );
    expect(readFileSync(join(folder, "fennec.json"), "utf8")).toBe(before);
    expect(readdirSync(join(folder, ".fennec"))).toEqual([]);
  });

  it("refuses a project too large to hold in memory, all files together", async () => {
    writeFileSync(join(folder, "assets/a.png"), new Uint8Array(600 * 1024));
    writeFileSync(join(folder, "assets/b.png"), new Uint8Array(600 * 1024));
    const storage = folderStorage(desktopFolder(folder, 1024 * 1024));
    await expect(storage.list()).rejects.toThrow("this project is larger than 1 MiB");
  });

  it("removes files, and says why it cannot", async () => {
    mkdirSync(join(folder, "replays"));
    writeFileSync(join(folder, "replays/old.txt"), "");
    const storage = folderStorage(desktopFolder(folder));
    await storage.apply({ write: new Map(), remove: ["replays/old.txt"] });
    expect(readdirSync(join(folder, "replays"))).toEqual([]);
    const again = storage.apply({ write: new Map(), remove: ["replays/old.txt"] });
    await expect(again).rejects.toThrow(/^Cannot remove replays\/old\.txt: ENOENT/);
  });
});

describe("a location of projects", () => {
  const locationOf = (path: string) =>
    folderLocation(desktopFolder(path), path, (name) => createDesktopFolder(path, name));

  it("creates the folder of a project, and refuses a name already taken", async () => {
    const location = locationOf(folder);
    const storage = await location.create("moon-garden");
    expect(storage.name).toBe("moon-garden");
    await storage.apply({ write: new Map([["fennec.json", new Blob(["{}"])]]), remove: [] });
    expect(readFileSync(join(folder, "moon-garden", "fennec.json"), "utf8")).toBe("{}");

    mkdirSync(join(folder, "Desert"));
    expect([...(await location.list())]).toEqual(expect.arrayContaining(["moon-garden", "desert"]));
    await expect(location.create("desert")).rejects.toThrow(/desert already exists$/);
    // Made by another program after the names were read.
    await expect(createDesktopFolder(folder, "moon-garden")).rejects.toMatch("EEXIST");
  });

  it("says why it cannot", async () => {
    await expect(locationOf(join(folder, "gone")).create("moon")).rejects.toThrow(
      /^Cannot read the folder .*gone: ENOENT/,
    );
  });

  it("writes paths as the system does", () => {
    expect(locationOf("D:\\Games").pathOf("moon")).toBe("D:\\Games\\moon");
    expect(locationOf("D:\\").pathOf("moon")).toBe("D:\\moon");
    expect(locationOf("/home/me").pathOf("moon")).toBe("/home/me/moon");
    expect(locationOf("Games").pathOf("moon")).toBe("Games/moon");
  });
});
