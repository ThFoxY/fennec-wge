import { describe, expect, it } from "vitest";
import { type FolderAccess, type FolderEntry, folderStorage } from "./folder-storage.ts";

/** A folder in memory. `links` are symbolic links; `read` remembers the files read. */
function memoryFolder(paths: readonly string[], links: readonly string[] = []) {
  const read: string[] = [];
  const access: FolderAccess = {
    name: "game",
    place: { kind: "zip" },
    maxSize: 1000,
    async readFolder(folder) {
      const prefix = folder === "" ? "" : `${folder}/`;
      const entries = new Map<string, FolderEntry>();
      for (const path of [...paths, ...links].filter((path) => path.startsWith(prefix))) {
        const [name = "", ...rest] = path.slice(prefix.length).split("/");
        const kind = rest.length > 0 ? "folder" : links.includes(path) ? "link" : "file";
        entries.set(name, { name, kind });
      }
      return [...entries.values()];
    },
    async readFile(path) {
      read.push(path);
      if (path.includes("locked")) throw "access is denied";
      return new Blob([path]);
    },
    writeFile: async () => undefined,
    removeFile: async () => undefined,
    explain: (error) => (typeof error === "string" ? error : undefined),
  };
  return { access, read };
}

describe("folderStorage", () => {
  it("lists the project's files and nothing else of the folder", async () => {
    const { access, read } = memoryFolder([
      "fennec.json",
      ".gitignore",
      ".git/config",
      "node_modules/x/index.js",
      "assets/a/b/hero.png",
      "assets/theme.ogg",
      "Objects/coin.object.json",
    ]);
    const files = await folderStorage(access).list();
    expect([...files.keys()].sort()).toEqual(
      [
        "fennec.json",
        ".gitignore",
        "assets/a/b/hero.png",
        "assets/theme.ogg",
        "Objects/coin.object.json",
      ].sort(),
    );
    expect(read.sort()).toEqual([".gitignore", "assets/a/b/hero.png", "fennec.json"]);
  });

  it("does not follow links in the project, and ignores the others", async () => {
    const outside = memoryFolder(["fennec.json"], ["node_modules"]);
    expect((await folderStorage(outside.access).list()).size).toBe(1);
    const inside = memoryFolder(["fennec.json"], ["assets/shared"]);
    await expect(folderStorage(inside.access).list()).rejects.toThrow(
      "assets/shared is a symbolic link",
    );
  });

  it("refuses what is neither a file nor a folder", async () => {
    const { access } = memoryFolder([]);
    const entries: FolderEntry[] = [{ name: "fennec.json", kind: "special" }];
    const pipe = { ...access, readFolder: async () => entries };
    await expect(folderStorage(pipe).list()).rejects.toThrow("fennec.json is neither a file");
  });

  it("stops at a depth no project has", async () => {
    const deep = `assets/${"a/".repeat(40)}hero.png`;
    const { access } = memoryFolder(["fennec.json", deep]);
    expect([...(await folderStorage(access).list()).keys()]).toEqual(["fennec.json"]);
  });

  it("does not write in a folder whose name differs by case, even an empty one", async () => {
    const { access } = memoryFolder(["Scenes/.keep", "objects/coin.object.json"]);
    const written: string[] = [];
    const storage = folderStorage({
      ...access,
      writeFile: async (path) => void written.push(path),
    });
    const write = (...paths: string[]) =>
      storage.apply({ write: new Map(paths.map((path) => [path, new Blob()])), remove: [] });
    await expect(write("fennec.json", "scenes/level-1/scene.json")).rejects.toThrow(
      "in game, rename Scenes to scenes first",
    );
    expect(written).toEqual([]);
    await write("objects/rock.object.json", "assets/a/hero.png");
    expect(written).toHaveLength(2);
  });

  it("says which file failed and why, and lets bugs through", async () => {
    const { access } = memoryFolder(["objects/locked.object.json"]);
    await expect(folderStorage(access).list()).rejects.toThrow(
      "Cannot read objects/locked.object.json: access is denied",
    );
    const broken = { ...access, readFolder: () => Promise.reject(new TypeError("a bug")) };
    await expect(folderStorage(broken).list()).rejects.toThrow(TypeError);
  });
});
