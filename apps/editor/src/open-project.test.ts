import { DEFAULT_IMAGE_SETTINGS } from "@fennec-wge/format";
import { describe, expect, it } from "vitest";
import { memoryStorage } from "./memory-storage.fixture.ts";
import {
  canSave,
  editFiles,
  hasUnsavedChanges,
  isBlocked,
  MAX_UNDO_STEPS,
  type OpenProject,
  openProject,
  redo,
  SaveError,
  saveProject,
  setImage,
  undo,
} from "./open-project.ts";
import { sampleFiles } from "./project-files.fixture.ts";
import type { ProjectStorage } from "./project-storage.ts";
import { readProject } from "./read-project.ts";

const HERO = "assets/hero.png";

function samplePng(): Blob {
  const bytes = sampleFiles().get("assets/sprites/fennec.png");
  if (bytes === undefined) throw new Error("The sample project has no fennec.png");
  return new Blob([bytes]);
}

async function bytesOf(files: ReadonlyMap<string, Blob>): Promise<Map<string, string>> {
  const entries = [...files].map(
    async ([path, blob]) =>
      [path, Buffer.from(await blob.arrayBuffer()).toString("base64")] as const,
  );
  return new Map((await Promise.all(entries)).sort(([a], [b]) => (a < b ? -1 : 1)));
}

async function canonicalProject() {
  const memory = memoryStorage();
  return { ...memory, open: await openProject(memory.storage) };
}

describe("openProject and saveProject", () => {
  it("keeps every byte of a project, and writes only the missing Git files", async () => {
    const files = sampleFiles();
    files.delete(".gitattributes");
    files.delete(".gitignore");
    const { storage, blobs, saves } = memoryStorage(files);
    const before = await bytesOf(blobs);
    const saved = await saveProject(await openProject(storage));
    expect([...(saves[0]?.write.keys() ?? [])].sort()).toEqual([".gitattributes", ".gitignore"]);
    expect(saves[0]?.remove).toEqual([]);
    const after = await bytesOf(blobs);
    after.delete(".gitattributes");
    after.delete(".gitignore");
    expect(after).toEqual(before);
    expect(saved.problems).toEqual([]);
    expect(canSave(saved)).toBe(false);
  });

  it("writes nothing when nothing changed", async () => {
    const { open, saves } = await canonicalProject();
    await saveProject(open);
    expect(saves).toEqual([]);
  });

  it("writes only the image imported and its settings", async () => {
    const { open, saves } = await canonicalProject();
    const edited = await setImage(open, HERO, samplePng(), DEFAULT_IMAGE_SETTINGS);
    expect(hasUnsavedChanges(open)).toBe(false);
    expect(hasUnsavedChanges(edited)).toBe(true);
    expect(edited.project?.images.map((image) => image.path)).toContain(HERO);
    const saved = await saveProject(edited);
    expect([...(saves[0]?.write.keys() ?? [])]).toEqual([HERO, `${HERO}.json`]);
    expect(hasUnsavedChanges(saved)).toBe(false);
  });

  it("removes a file that saving renames", async () => {
    const files = sampleFiles();
    files.set("objects/old-name.object.json", files.get("objects/coin.object.json") as never);
    files.delete("objects/coin.object.json");
    const { storage, saves } = memoryStorage(files);
    await saveProject(await openProject(storage));
    expect(saves[0]?.write.has("objects/coin.object.json")).toBe(true);
    expect(saves[0]?.remove).toEqual(["objects/old-name.object.json"]);
  });

  it("does not save over a rename by case, which Windows would lose", async () => {
    const files = sampleFiles();
    files.set("objects/Coin.object.json", files.get("objects/coin.object.json") as never);
    files.delete("objects/coin.object.json");
    const { storage, saves } = memoryStorage(files);
    const open = await openProject(storage);
    await expect(saveProject(open)).rejects.toThrow(
      /rename objects\/Coin\.object\.json to objects\/coin\.object\.json/,
    );
    expect(saves).toEqual([]);
  });

  it("does not import into a folder that differs only by case", async () => {
    // Without objects, instances and events, the project is still valid without its images.
    const files = new Map<string, Uint8Array<ArrayBuffer> | string>();
    for (const [path, bytes] of sampleFiles()) {
      if (path.endsWith(".jsonl")) files.set(path, "");
      else if (!/^(?:assets|objects)\/|\.events$/.test(path)) files.set(path, bytes);
    }
    files.set("Assets/hero.png", "the user's file");
    const { storage, saves } = memoryStorage(files);
    const open = await openProject(storage);
    const edited = await setImage(open, HERO, samplePng(), DEFAULT_IMAGE_SETTINGS);
    expect(canSave(edited)).toBe(true);
    await expect(saveProject(edited)).rejects.toThrow(/rename Assets to assets first/);
    expect(saves).toEqual([]);
  });

  it("does not overwrite a file changed outside the editor", async () => {
    const { open, blobs, saves } = await canonicalProject();
    const path = "assets/sprites/gem-0.png";
    const image = open.current.images.get(path) as Blob;
    const edited = await setImage(open, path, image, { filtering: "pixel", grid: null });
    blobs.set(`${path}.json`, new Blob(["{}"]));
    await expect(saveProject(edited)).rejects.toThrow(/gem-0\.png\.json was changed outside/);
    expect(saves).toEqual([]);
  });

  it("does not overwrite an image added outside the editor at the same path", async () => {
    const { open, blobs } = await canonicalProject();
    const edited = await setImage(open, HERO, samplePng(), DEFAULT_IMAGE_SETTINGS);
    blobs.set(HERO, new Blob(["another image"]));
    await expect(saveProject(edited)).rejects.toThrow(/hero\.png was changed outside/);
  });

  it("can try a save again after it failed halfway", async () => {
    const files = sampleFiles();
    files.set("objects/old-name.object.json", files.get("objects/coin.object.json") as never);
    files.delete("objects/coin.object.json");
    const { storage, blobs } = memoryStorage(files);
    const open = await openProject(storage);
    const failing: ProjectStorage = {
      ...storage,
      apply: async (changes) => {
        await storage.apply(changes);
        throw new Error("the disk went away");
      },
    };
    await expect(saveProject({ ...open, storage: failing })).rejects.toThrow("the disk went away");
    const saved = await saveProject(open);
    expect(saved.problems).toEqual([]);
    expect(blobs.has("objects/old-name.object.json")).toBe(false);
  });

  it("can save after a failed save and more edits, even back to the first settings", async () => {
    const { open, storage, blobs } = await canonicalProject();
    const path = "assets/sprites/gem-0.png";
    const image = open.current.images.get(path) as Blob;
    const before = await blobs.get(`${path}.json`)?.text();
    const failing: ProjectStorage = {
      ...storage,
      apply: async (changes) => {
        await storage.apply(changes);
        throw new Error("the disk went away");
      },
    };
    const edited = await setImage(open, path, image, { filtering: "pixel", grid: null });
    const error = await saveProject({ ...edited, storage: failing }).catch((caught) => caught);
    expect(error).toBeInstanceOf(SaveError);
    const after = { ...(error as SaveError).open, storage };
    expect(hasUnsavedChanges(after)).toBe(true);
    const smooth = await setImage(after, path, image, { filtering: "smooth", grid: null });
    await saveProject(smooth);
    expect(await blobs.get(`${path}.json`)?.text()).toContain('"smooth"');

    // The file now holds "smooth", as if this attempt had written it: back to the start.
    const attempt = new Map([[`${path}.json`, blobs.get(`${path}.json`)]]);
    const back = await setImage({ ...after, attempts: [attempt] }, path, image, {
      filtering: "project",
      grid: null,
    });
    const saved = await saveProject(back);
    expect(await blobs.get(`${path}.json`)?.text()).toBe(before);
    expect(hasUnsavedChanges(saved)).toBe(false);
  });
});

describe("undo and redo", () => {
  const pixel = { ...DEFAULT_IMAGE_SETTINGS, filtering: "pixel" } as const;
  const smooth = { ...DEFAULT_IMAGE_SETTINGS, filtering: "smooth" } as const;
  const imageOf = (open: OpenProject): Blob => {
    const image = open.current.images.get(HERO);
    if (image === undefined) throw new Error("no image");
    return image;
  };
  const filtering = (open: OpenProject) =>
    open.project?.images.find(({ path }) => path === HERO)?.settings.filtering;

  it("goes back and forth between edits, and forgets what was undone after a new one", async () => {
    const { open } = await canonicalProject();
    expect(undo(open)).toBe(open);
    expect(redo(open)).toBe(open);
    const png = samplePng();
    const first = await setImage(open, HERO, png, pixel);
    const second = await setImage(first, HERO, png, smooth);
    expect(filtering(undo(second))).toBe("pixel");
    expect(filtering(undo(undo(second)))).toBeUndefined();
    expect(hasUnsavedChanges(undo(undo(second)))).toBe(false);
    expect(filtering(redo(redo(undo(undo(second)))))).toBe("smooth");
    const other = await setImage(undo(second), HERO, png, DEFAULT_IMAGE_SETTINGS);
    expect(other.future).toEqual([]);
    expect(filtering(undo(other))).toBe("pixel");
  });

  it("keeps a limited number of steps", async () => {
    let { open } = await canonicalProject();
    const png = samplePng();
    for (let step = 0; step < MAX_UNDO_STEPS + 3; step++) {
      open = await setImage(open, HERO, png, step % 2 === 0 ? pixel : smooth);
    }
    expect(open.past.length).toBe(MAX_UNDO_STEPS);
  });

  it("undoes across a save, and can save each state exactly", async () => {
    const { open, blobs, saves } = await canonicalProject();
    const before = await bytesOf(blobs);
    const saved = await saveProject(await setImage(open, HERO, samplePng(), pixel));
    const after = await bytesOf(blobs);
    expect(hasUnsavedChanges(saved)).toBe(false);
    const undone = undo(saved);
    expect(hasUnsavedChanges(undone)).toBe(true);
    const savedAgain = await saveProject(undone);
    // Only the image imported goes: the others did not change.
    expect([...(saves[1]?.write.keys() ?? [])]).toEqual([]);
    expect(saves[1]?.remove.toSorted()).toEqual([HERO, `${HERO}.json`]);
    expect(await bytesOf(blobs)).toEqual(before);
    await saveProject(redo(savedAgain));
    expect(await bytesOf(blobs)).toEqual(after);
  });

  it("keeps an image that an undo removes from a disk read later, as browsers do", async () => {
    const memory = memoryStorage();
    /** Fails once its file is gone, like a file of a folder open in a browser. */
    class DiskFile extends Blob {
      readonly path: string;
      constructor(path: string, content: Blob, bytes: ArrayBuffer) {
        super([bytes]);
        this.path = path;
        this.content = content;
      }
      private readonly content: Blob;
      override async arrayBuffer() {
        if (memory.blobs.get(this.path) !== this.content) throw new Error("the file is gone");
        return super.arrayBuffer();
      }
    }
    const list = async () => {
      const entries = [...memory.blobs].map(
        async ([path, blob]) => [path, new DiskFile(path, blob, await blob.arrayBuffer())] as const,
      );
      return new Map(await Promise.all(entries));
    };
    const png = samplePng();
    let open = await openProject({ ...memory.storage, list });
    open = await saveProject(await setImage(open, HERO, png, pixel));
    open = await saveProject(await setImage(open, HERO, imageOf(open), smooth));
    open = await saveProject(undo(undo(open)));
    expect(memory.blobs.has(HERO)).toBe(false);
    await saveProject(redo(redo(open)));
    expect(await memory.blobs.get(HERO)?.arrayBuffer()).toEqual(await png.arrayBuffer());
  });

  it("shares the images between steps, even after a save", async () => {
    const { open } = await canonicalProject();
    const path = "fennec.json";
    const text = open.current.files.get(path) ?? "";
    const renamed = editFiles(open, new Map([[path, text.replace('"name": "', '"name": "New ')]]));
    const saved = await saveProject(renamed);
    expect(undo(saved).current.images).toBe(saved.current.images);
  });

  it("adds no step for settings that do not change", async () => {
    const { open } = await canonicalProject();
    const edited = undo(await setImage(open, HERO, samplePng(), pixel));
    const path = "assets/sprites/gem-0.png";
    const image = edited.project?.images.find((candidate) => candidate.path === path);
    const content = edited.current.images.get(path);
    if (image === undefined || content === undefined) throw new Error("no gem");
    expect(await setImage(edited, path, content, image.settings)).toBe(edited);
  });

  it("forgets the edits when a save finds other files changed, so undo keeps them", async () => {
    const { open, blobs } = await canonicalProject();
    const edited = await setImage(open, HERO, samplePng(), pixel);
    const scene = "scenes/level-1/level-1.events";
    const pulled = `${await blobs.get(scene)?.text()}\n# A comment from a teammate\n`;
    blobs.set(scene, new Blob([pulled]));
    const saved = await saveProject(edited);
    expect(saved.current.files.get(scene)).toBe(pulled);
    expect(saved.past).toEqual([]);
  });
});

describe("broken projects", () => {
  it("shows a broken project with its problems, and does not save it", async () => {
    const files = new Map<string, Uint8Array<ArrayBuffer> | string>(sampleFiles());
    files.set("objects/coin.object.json", "{");
    const { storage, saves } = memoryStorage(files);
    const open = await openProject(storage);
    expect(open.project).toBeUndefined();
    expect(open.problems[0]).toMatchObject({ file: "objects/coin.object.json", severity: "error" });
    expect(isBlocked(open)).toBe(true);
    expect(canSave(open)).toBe(false);
    await expect(saveProject(open)).rejects.toThrow(/Fix the errors/);
    expect(saves).toEqual([]);
  });

  it("does not save a file whose text it could not decode", async () => {
    const files = sampleFiles();
    const events = files.get("scenes/level-1/level-1.events") as Uint8Array;
    files.set("scenes/level-1/level-1.events", new Uint8Array([...events, 0x23, 0xff, 0x0a]));
    const open = await openProject(memoryStorage(files).storage);
    expect(open.problems.map((problem) => problem.code)).toContain("unreadable-file");
    expect(canSave(open)).toBe(false);
    await expect(saveProject(open)).rejects.toThrow(/Fix the errors/);
  });
});

describe("readProject", () => {
  it("refuses a storage without fennec.json", async () => {
    const { storage } = memoryStorage(new Map([["notes.txt", "hello"]]));
    await expect(readProject(storage)).rejects.toThrow("sample has no fennec.json");
  });

  it("reports misplaced files and ignores the rest of the folder", async () => {
    const files = new Map<string, Uint8Array<ArrayBuffer> | string>(sampleFiles());
    files.set("README.md", "hello");
    files.set("Objects/a.txt", "").set("Objects/b.txt", "");
    files.set("objects/deep/coin.object.json", "{}").set("objects/deep/b.txt", "");
    files.set("assets/theme.ogg", "sound");
    const read = await readProject(memoryStorage(files).storage);
    expect(read.problems.map((problem) => problem.file)).toEqual(["Objects", "objects/deep"]);
    expect([...read.files.keys()].sort()).toEqual([...sampleFiles().keys()].sort());
  });

  it("counts what it keeps of each image", async () => {
    const files = new Map<string, Uint8Array<ArrayBuffer> | string>([
      ["fennec.json", "{}"],
      ["assets/a.png", "0".repeat(600)],
      ["assets/b.png", "0".repeat(600)],
    ]);
    const limits = { maxEntries: 100, maxFileSize: 1000, maxTotalSize: 1000 };
    await expect(readProject(memoryStorage(files).storage, limits)).rejects.toThrow(/too large/);
  });

  it("refuses files over the size limits", async () => {
    const { storage } = memoryStorage();
    const limits = { maxEntries: 100, maxFileSize: 10, maxTotalSize: 1000 };
    await expect(readProject(storage, limits)).rejects.toThrow(/files are too large/);
  });
});
