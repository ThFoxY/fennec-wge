import type { ProjectSettings } from "@fennec-wge/format";
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  addLabel,
  addObject,
  addScene,
  createProject,
  suggestObjectName,
  zipFolder,
} from "./create-project.ts";
import { memoryStorage } from "./memory-storage.fixture.ts";
import { hasUnsavedChanges, openProject, saveProject, undo } from "./open-project.ts";
import { sampleFiles } from "./project-files.fixture.ts";
import { newZipStorage, zipStorage } from "./zip-storage.ts";

const SETTINGS: ProjectSettings = { width: 320, height: 180, textureFiltering: "pixel" };
const SHEET = "assets/sprites/fennec.png";
const SCENE = { name: "Cave", width: 640, height: 180, backgroundColor: "#102030" };

const sample = () => openProject(memoryStorage().storage);

describe("createProject", () => {
  it("writes nothing before the first save, then a project without problems", async () => {
    const { storage, saves } = memoryStorage(new Map());
    const open = await createProject(storage, "My Game", SETTINGS);
    expect(open.problems).toEqual([]);
    expect(hasUnsavedChanges(open)).toBe(true);
    expect(saves).toEqual([]);

    const saved = await saveProject(open);
    expect([...(saves[0]?.write.keys() ?? [])].sort()).toEqual([
      ".gitattributes",
      ".gitignore",
      "fennec.json",
      "scenes/level-1/instances.jsonl",
      "scenes/level-1/scene.json",
    ]);
    expect(saved.problems).toEqual([]);
    expect(hasUnsavedChanges(saved)).toBe(false);
    expect(saved.project?.manifest).toMatchObject({ name: "My Game", settings: SETTINGS });
    expect(saved.project?.scenes[0]?.definition).toMatchObject({ width: 320, height: 180 });
  });

  it("keeps the images and the lines for Git already in the folder", async () => {
    const image = sampleFiles().get(SHEET) ?? "";
    const { storage, blobs } = memoryStorage(
      new Map([
        [SHEET, image],
        [".gitignore", "node_modules/\n"],
      ]),
    );
    const open = await createProject(storage, "My Game", SETTINGS);
    expect(open.problems).toEqual([]);
    const saved = await saveProject(open);
    expect(saved.project?.images.map(({ path }) => path)).toEqual([SHEET]);
    expect(await blobs.get(".gitignore")?.text()).toMatch(/^node_modules\/\n[\s\S]*\.fennec\//);
    expect(await blobs.get(SHEET)?.bytes()).toEqual(image);
  });

  it.each(["fennec.json", "scenes/level-1/scene.json", "objects/notes.txt"])(
    "refuses a folder that holds %s",
    async (path) => {
      const { storage, saves } = memoryStorage(new Map([[path, "{}"]]));
      await expect(createProject(storage, "My Game", SETTINGS)).rejects.toThrow(
        `sample already holds ${path}`,
      );
      expect(saves).toEqual([]);
    },
  );

  it.each(["Fennec.json", "Scenes/level-1/scene.json", "scenes/a/b/scene.json"])(
    "refuses at once a folder that holds %s, which saving would refuse",
    async (path) => {
      const { storage } = memoryStorage(new Map([[path, "{}"]]));
      await expect(createProject(storage, "My Game", SETTINGS)).rejects.toThrow(
        path.split("/").slice(0, 2).join("/").replace("Scenes/level-1", "Scenes"),
      );
    },
  );

  it("names the file that prevents it", async () => {
    const { storage } = memoryStorage(new Map([["assets/broken.png", "not an image"]]));
    await expect(createProject(storage, "My Game", SETTINGS)).rejects.toThrow("assets/broken.png");
  });

  it("keeps a project that cannot be saved yet, and says how to save it", async () => {
    const { storage, blobs } = memoryStorage(new Map());
    const open = await createProject(storage, "My Game", SETTINGS);
    blobs.set(".gitignore", new Blob(["node_modules/\n"]));
    await expect(saveProject(open)).rejects.toThrow(/\.gitignore is now in sample.+save again$/);
    blobs.delete(".gitignore");
    blobs.set("Scenes/notes.txt", new Blob());
    await expect(saveProject(open)).rejects.toThrow(
      "rename Scenes to scenes first, then save again",
    );
    blobs.delete("Scenes/notes.txt");
    expect((await saveProject(open)).problems).toEqual([]);
  });

  it("refuses a name the format refuses", async () => {
    const { storage } = memoryStorage(new Map());
    await expect(createProject(storage, "", SETTINGS)).rejects.toThrow("must not be empty");
  });

  it("goes in a folder of a new zip, which opens again", async () => {
    const zips: [string, Blob][] = [];
    const storage = newZipStorage("my-game", (...zip) => zips.push(zip));
    await saveProject(await createProject(storage, "My Game", SETTINGS));
    const [name, zip] = zips[0] ?? ["", new Blob()];
    expect(name).toBe("my-game.zip");
    const bytes = await zip.bytes();
    expect(Object.keys(unzipSync(bytes))).toContain("my-game/fennec.json");
    const again = await openProject(zipStorage(name, bytes, () => undefined));
    expect(again.problems).toEqual([]);
  });
});

describe("addScene", () => {
  it("adds an empty scene, which can be undone", async () => {
    const before = await sample();
    const after = addScene(before, SCENE, "newscene0001");
    const scene = after.project?.scenes.find(({ definition }) => definition.name === "Cave");
    expect(scene?.definition).toMatchObject({ ...SCENE, id: "newscene0001" });
    expect(scene?.definition.layers).toHaveLength(1);
    expect(scene?.instances).toEqual([]);
    expect(after.problems).toEqual([]);
    expect(undo(after).current).toBe(before.current);
  });

  it("changes only the files of the new scene", async () => {
    const before = await sample();
    const after = addScene(before, SCENE);
    const changed = [...after.current.files].filter(
      ([path, text]) => before.current.files.get(path) !== text,
    );
    expect(changed.map(([path]) => path).sort()).toEqual([
      "scenes/cave/instances.jsonl",
      "scenes/cave/scene.json",
    ]);
  });

  it.each([
    ["Level 1", 'already has the name "Level 1"'],
    ["level-1", 'already has the name "level-1"'],
    ["!!!", "at least one Latin letter or digit"],
    ["con", "Windows reserves"],
  ])("refuses the name %s", async (name, message) => {
    const open = await sample();
    expect(() => addScene(open, { ...SCENE, name })).toThrow(message);
  });
});

it("asks to fix a project with errors, instead of blaming the new name", async () => {
  const files = sampleFiles();
  const coin = files.get("objects/coin.object.json") ?? new Uint8Array();
  const text = new TextDecoder().decode(coin).replace(/"id": "\w+"/, '"id": "0therc0in001"');
  files.set("objects/coin-2.object.json", new TextEncoder().encode(text));
  const open = await openProject(memoryStorage(files).storage);
  expect(() => addScene(open, SCENE)).toThrow("Fix the errors of the project first");
});

describe("zipFolder", () => {
  it.each([
    ["My Game", "my-game"],
    ["Con", "game"],
    ["ゲーム", "game"],
  ])("puts %s in %s", (name, folder) => expect(zipFolder(name)).toBe(folder));
});

describe("addObject", () => {
  it("makes a backdrop or an active that shows a cell of an image", async () => {
    let open = await sample();
    const picture = { image: SHEET, cell: 1 };
    open = addObject(open, { name: "Rock", kind: "backdrop", ...picture });
    open = addObject(open, { name: "Hero", kind: "active", ...picture });
    expect(open.problems).toEqual([]);
    const find = (name: string) => open.project?.objects.find((object) => object.name === name);
    expect(find("Rock")?.properties).toEqual(picture);
    expect(find("Hero")?.properties).toEqual({
      animations: { idle: { fps: 10, frames: [picture], loop: true } },
      startAnimation: "idle",
    });
  });

  it("makes characters and solid ground ready to play", async () => {
    let open = await sample();
    for (const kind of ["platform", "eightDirection", "solid"] as const) {
      open = addObject(open, { name: kind, kind, image: SHEET, cell: 0 });
    }
    expect(open.problems).toEqual([]);
    const made = open.project?.objects.filter(({ behaviors }) => behaviors.length > 0) ?? [];
    expect(made.map(({ name, behaviors }) => [name, behaviors[0]?.type])).toEqual(
      expect.arrayContaining([
        ["platform", "fennec.platform"],
        ["eightDirection", "fennec.eight-direction"],
        ["solid", "fennec.solid"],
      ]),
    );
  });

  it("refuses a name in use, a name without a file name, and a cell that is not there", async () => {
    const open = await sample();
    const object = { kind: "backdrop", image: SHEET, cell: 0 } as const;
    expect(() => addObject(open, { ...object, name: "coin" })).toThrow("already has the name");
    expect(() => addObject(open, { ...object, name: "?" })).toThrow("Latin letter");
    expect(() => addObject(open, { ...object, name: "Rock", cell: 999 })).toThrow("from 0 to 5");
  });
});

describe("addLabel", () => {
  it("makes a text and a counter", async () => {
    let open = await sample();
    const look = { size: 24, color: "#ff8800" };
    open = addLabel(open, { ...look, name: "Title", type: "fennec.text", text: "Lost\nTry again" });
    open = addLabel(open, { ...look, name: "Lives", type: "fennec.counter", value: 3 });
    expect(open.problems).toEqual([]);
    const find = (name: string) => open.project?.objects.find((object) => object.name === name);
    expect(find("Title")?.properties).toEqual({ ...look, text: "Lost\nTry again" });
    expect(find("Lives")?.properties).toEqual({ ...look, value: 3 });
  });

  it("refuses the name of a built-in of events", async () => {
    const label = { type: "fennec.counter", size: 16, color: "#ffffff", value: 0 } as const;
    const open = await sample();
    expect(() => addLabel(open, { ...label, name: "Keyboard" })).toThrow("built-in of events");
  });
});

describe("suggestObjectName", () => {
  it.each([
    ["assets/my-hero.png", "My Hero"],
    ["assets/tiles/GrassTop_2.PNG", "Grass Top 2"],
    ["assets/été.webp", "Ete"],
  ])("names %s %s", (path, name) => expect(suggestObjectName(path)).toBe(name));
});
