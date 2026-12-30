import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createProject, type NewProject } from "./create-project.ts";
import { GAME_TYPES, kitFolders, readKit } from "./kits.ts";
import { memoryStorage } from "./memory-storage.fixture.ts";
import { openProject, saveProject } from "./open-project.ts";
import { gameToPlay } from "./play-game.ts";
import { filesOf } from "./project-files.fixture.ts";

const KITS = fileURLToPath(new URL("../kits", import.meta.url));

/** Pictures come from the address the page gives them: here, from the disk. */
beforeEach(() => {
  vi.stubGlobal("fetch", async (url: string) => {
    const path = url.slice(url.indexOf("/kits/") + "/kits/".length).replace(/\?.*$/, "");
    return new Response(readFileSync(join(KITS, path)));
  });
});
afterEach(() => vi.unstubAllGlobals());

const chosen = (gameType: string, width = 640, height = 360): NewProject => ({
  name: "Moon Garden",
  slug: "moon-garden",
  author: "",
  description: "",
  gameType,
  settings: { width, height, textureFiltering: "pixel" },
});

it("has a folder for each type that can be picked, but the empty one", () => {
  const ready = GAME_TYPES.filter(({ id, isReady }) => isReady === true && id !== "empty");
  expect(readdirSync(KITS).sort()).toEqual(ready.map(({ id }) => id).sort());
});

describe.each(readdirSync(KITS).map((path) => basename(path)))("the kit %s", (type) => {
  it("is a project without problems, as fennec check sees it", async () => {
    const { storage } = memoryStorage(filesOf(join(KITS, type)));
    expect((await openProject(storage)).problems).toEqual([]);
  });

  it("starts a project that can be saved, opened again and played", async () => {
    const { storage } = memoryStorage(new Map());
    const saved = await saveProject(
      await createProject(storage, chosen(type), await readKit(type)),
    );
    expect(saved.problems).toEqual([]);
    const again = await openProject(storage);
    expect(again.problems).toEqual([]);
    expect(again.project?.manifest).toMatchObject({ name: "Moon Garden", gameType: type });
    expect(again.project?.objects.length).toBeGreaterThan(0);
    const scene = again.project?.scenes[0]?.definition.id ?? "";
    expect(gameToPlay(again, scene).events).toContain("createEventSystem");
  });

  it("fills a larger screen", async () => {
    const { storage } = memoryStorage(new Map());
    const large = await createProject(storage, chosen(type, 1920, 1080), await readKit(type));
    expect(large.project?.scenes[0]?.definition).toMatchObject({ width: 1920, height: 1080 });
  });
});

it("gives the folders of a kit, and none for an empty project", async () => {
  expect(kitFolders("platformer")).toEqual(["Characters", "HUD", "Items", "Platforms", "Scenery"]);
  expect(kitFolders("empty")).toEqual([]);
  expect((await readKit("empty")).size).toBe(0);
});
