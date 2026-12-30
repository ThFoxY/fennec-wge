import type { Project } from "@fennec-wge/format";
import { describe, expect, it } from "vitest";
import { moveObject, removeFolder, removeFolderWithContent, setFolder } from "./folder-edits.ts";
import { type FolderNode, folderPaths, folderTree } from "./folders.ts";
import { removeObject } from "./manage-project.ts";
import { memoryStorage } from "./memory-storage.fixture.ts";
import { type OpenProject, openProject, saveProject, undo } from "./open-project.ts";
import { sampleFiles } from "./project-files.fixture.ts";

const COIN = "c0i5n4k2m8qz";
const BLUE = "#a7b7e0";

/** The sample, whose objects are in Characters, Items, UI, and no folder; events use none. */
async function sample(changes: Record<string, string> = {}): Promise<OpenProject> {
  const files = new Map<string, Uint8Array<ArrayBuffer> | string>(sampleFiles());
  for (const [path, text] of Object.entries(changes)) files.set(path, text);
  return openProject(memoryStorage(files).storage);
}

const projectOf = ({ project, problems }: OpenProject): Project => {
  expect(problems).toEqual([]);
  if (project === undefined) throw new Error("no project");
  return project;
};
const paths = (open: OpenProject) => folderPaths(projectOf(open));
const files = (open: OpenProject) => projectOf(open).folders;
const folderOf = (open: OpenProject, name: string) =>
  projectOf(open).objects.find((object) => object.name === name)?.folder;

/** Items, with Coin inside, moved in Things. */
const nested = async () =>
  setFolder(await sample(), { path: "Things/Items", color: BLUE }, "Items");

describe("folderTree", () => {
  it("shows folders in folders, with their color and their objects", async () => {
    const root = folderTree(projectOf(await nested()));
    const show = ({ name, color, folders, objects }: FolderNode): unknown => [
      name,
      color,
      objects.map((object) => object.name),
      folders.map(show),
    ];
    expect(root.objects).toHaveLength(1);
    expect(root.folders.map(({ name }) => name)).toEqual(["Characters", "Things", "UI"]);
    expect(root.folders.slice(1, 2).map(show)).toEqual([
      ["Things", undefined, [], [["Items", BLUE, ["Coin"], []]]],
    ]);
  });
});

describe("setFolder", () => {
  it("creates an empty folder, saved in its own file", async () => {
    const open = setFolder(await sample(), { path: "Enemies/Flying" });
    expect(files(open)).toEqual([{ path: "Enemies/Flying" }]);
    const saved = await saveProject(open);
    expect(paths(saved)).toContain("Enemies/Flying");
    expect(paths(undo(saved))).not.toContain("Enemies");
  });

  it("moves its objects and the folders inside it", async () => {
    const open = setFolder(await nested(), { path: "World" }, "Things");
    expect(files(open)).toEqual([{ path: "World/Items", color: BLUE }]);
    expect(folderOf(open, "Coin")).toBe("World/Items");
  });

  it("keeps the folder it leaves, now empty", async () => {
    const open = setFolder(await nested(), { path: "Items", color: BLUE }, "Things/Items");
    expect(files(open)).toEqual([{ path: "Items", color: BLUE }, { path: "Things" }]);
  });

  it("changes the letters of a name only", async () => {
    const open = setFolder(await sample(), { path: "ITEMS", color: BLUE }, "Items");
    expect(folderOf(open, "Coin")).toBe("ITEMS");
  });

  it("refuses a name already used, no name, and a folder inside itself", async () => {
    const open = await sample();
    expect(() => setFolder(open, { path: "items" })).toThrow("already has the folder Items");
    expect(() => setFolder(open, { path: "UI" }, "Items")).toThrow("already has the folder UI");
    expect(() => setFolder(open, { path: "" })).toThrow("must not be empty");
    expect(() => setFolder(open, { path: "Items/In" }, "Items")).toThrow("inside itself");
  });
});

describe("removeFolder", () => {
  it("moves what it holds to the folder above", async () => {
    const open = removeFolder(await nested(), "Things");
    expect(folderOf(open, "Coin")).toBe("Items");
    expect(files(open)).toEqual([{ path: "Items", color: BLUE }]);
    expect(folderOf(removeFolder(open, "Items"), "Coin")).toBe("");
  });

  it("keeps the color of the folder already there when two become one", async () => {
    const both = setFolder(await nested(), { path: "Items", color: "#c4ae90" });
    const open = removeFolder(both, "Things");
    expect(files(open)).toEqual([{ path: "Items", color: "#c4ae90" }]);
    expect(folderOf(open, "Coin")).toBe("Items");
  });
});

describe("removeFolderWithContent", () => {
  it("removes its objects, their instances and the folders inside", async () => {
    const open = removeFolderWithContent(await nested(), "Things");
    const { objects, scenes } = projectOf(open);
    expect(paths(open)).toEqual(["Characters", "UI"]);
    expect(objects.some(({ id }) => id === COIN)).toBe(false);
    expect(
      scenes.flatMap(({ instances }) => instances).some(({ objectId }) => objectId === COIN),
    ).toBe(false);
  });

  it("refuses when events use one of its objects, and names it", async () => {
    const open = await sample({
      "functions.events": "function clear()\n  do Coin.destroy()\n",
    });
    expect(() => removeFolderWithContent(open, "Items")).toThrow(
      /^Events use Coin, so it cannot be removed.*functions\.events \(line 2\)/,
    );
  });
});

describe("folders that lose their last object", () => {
  it("stay until they are deleted", async () => {
    const moved = moveObject(await sample(), COIN, "UI");
    expect(files(moved)).toEqual([{ path: "Items" }]);
    // Its own file goes away once the folder holds something again.
    expect(files(moveObject(moved, COIN, "Items"))).toEqual([]);
    expect(files(removeObject(await sample(), COIN))).toEqual([{ path: "Items" }]);
    expect(files(removeFolder(moved, "Items"))).toEqual([]);
  });
});
