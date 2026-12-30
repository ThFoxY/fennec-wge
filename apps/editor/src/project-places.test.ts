import { beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStorage } from "./memory-storage.fixture.ts";
import { type OpenProject, openProject } from "./open-project.ts";
import { sampleFiles } from "./project-files.fixture.ts";
import { findOriginal, findProject, readProjectId, rememberProject } from "./project-places.ts";
import type { ProjectPlace, RecentProject } from "./recent-projects.ts";

// The browser's database, which Node does not have.
const kept = vi.hoisted(() => new Map<string, RecentProject>());
vi.mock("./recent-projects.ts", () => ({
  listRecent: async () => [...kept.values()],
  removeRecent: async (id: string) => kept.delete(id),
  updateRecent: async (
    id: string,
    change: (before: RecentProject | undefined) => RecentProject | undefined,
  ) => {
    const after = change(kept.get(id));
    if (after !== undefined) kept.set(id, after);
  },
}));
beforeEach(() => kept.clear());

/** A folder of the browser that holds `fennec.json`, or says why it cannot be read. */
function folder(name: string, failure?: string): ProjectPlace {
  const handle = {
    name,
    isSameEntry: async (other: { name: string }) => other.name === name,
    getFileHandle: async () => {
      if (failure !== undefined) throw new DOMException("", failure);
    },
    requestPermission: async () => (failure === "NotAllowedError" ? "denied" : "granted"),
  };
  return { kind: "folder", handle: handle as unknown as FileSystemDirectoryHandle };
}

/** The sample project, opened from a place. */
async function openedFrom(place: ProjectPlace, name = "sample"): Promise<OpenProject> {
  return openProject({ ...memoryStorage().storage, place, name });
}

const only = () => {
  const [project, ...others] = kept.values();
  if (project === undefined || others.length > 0) throw new Error("not one project");
  return project;
};

describe("rememberProject", () => {
  it("keeps the pin and the picture when a project opens again", async () => {
    await rememberProject(await openedFrom(folder("game"), "game"));
    const picture = { bytes: new ArrayBuffer(1), type: "image/webp" };
    kept.set(only().id, { ...only(), isPinned: true, isMissing: true, picture });
    await rememberProject(await openedFrom(folder("moved"), "moved"));
    expect(only()).toMatchObject({ where: "moved", isPinned: true, isMissing: false, picture });
  });

  it("does not lose a folder to a zip of the same project", async () => {
    await rememberProject(await openedFrom(folder("game"), "game"));
    await rememberProject(await openedFrom({ kind: "zip" }, "game.zip"));
    expect(only()).toMatchObject({ where: "game", place: { kind: "folder" } });
  });

  it("leaves out a project with errors", async () => {
    const files = new Map<string, Uint8Array<ArrayBuffer> | string>(sampleFiles());
    files.set("fennec.json", '{ "id": "k3x9w2a7p1qd" }');
    const broken = await openProject(memoryStorage(files).storage);
    await rememberProject(broken);
    expect(kept.size).toBe(0);
    expect(readProjectId(broken)).toBe("k3x9w2a7p1qd");
  });
});

describe("findOriginal", () => {
  const originalOf = async (known: ProjectPlace, opened: ProjectPlace) => {
    await rememberProject(await openedFrom(known));
    return findOriginal(await openedFrom(opened));
  };
  it("finds a project in two folders", async () => {
    expect(await originalOf(folder("game"), folder("copy"))).toBe(only());
    // The browser does not say whether it is still there.
    expect(await originalOf(folder("game", "NotAllowedError"), folder("copy"))).toBe(only());
  });

  it("finds none for the same folder, one that moved, or a zip", async () => {
    expect(await originalOf(folder("game"), folder("game"))).toBeUndefined();
    expect(await originalOf(folder("game", "NotFoundError"), folder("new"))).toBeUndefined();
    expect(await originalOf(folder("game"), { kind: "zip" })).toBeUndefined();
  });
});

describe("findProject", () => {
  const find = async (place: ProjectPlace) => {
    await rememberProject(await openedFrom(place));
    return findProject(only());
  };
  it("gives the folder, or nothing when it is gone", async () => {
    expect(await find(folder("game"))).toMatchObject({ name: "game" });
    expect(await find(folder("game", "NotFoundError"))).toBeUndefined();
  });

  it("says when the browser refuses", async () => {
    await expect(find(folder("game", "NotAllowedError"))).rejects.toThrow("may not open");
  });
});
