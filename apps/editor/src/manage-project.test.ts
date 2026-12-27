import { toCanonicalJson } from "@fennec-wge/format";
import { describe, expect, it } from "vitest";
import { changeScene, removeObject, removeScene, renameObject } from "./manage-project.ts";
import { memoryStorage } from "./memory-storage.fixture.ts";
import { type OpenProject, openProject, saveProject, undo } from "./open-project.ts";
import { sampleFiles } from "./project-files.fixture.ts";

const COIN = "c0i5n4k2m8qz";
const LEVEL = "scenes/level-1/level-1.events";
const EVENTS = `# The Coin.
event k3x9w2a7p1qd "Collect a Coin"
  when Player.collidesWith(Coin)
  do Coin.destroy()

  disabled event q8m2c5v0b7ne
    do Coin.destroy()
`;
const FUNCTIONS = `function clear()
  do Coin.destroy()
`;

/** The files of the sample project, and others, by path. */
const filesWith = (changes: Record<string, string>) =>
  new Map<string, Uint8Array<ArrayBuffer> | string>([...sampleFiles(), ...Object.entries(changes)]);

/** Opens the sample project with other files, by path. */
async function sample(changes: Record<string, string> = {}) {
  const memory = memoryStorage(filesWith(changes));
  const open = await openProject(memory.storage);
  expect(open.problems).toEqual([]);
  return { ...memory, open };
}

const sceneId = ({ project }: OpenProject, name: string) =>
  project?.scenes.find(({ definition }) => definition.name === name)?.definition.id ?? "";

/** The paths of the files an edit writes or removes. */
const changed = (before: OpenProject, after: OpenProject) =>
  [...new Set([...before.current.files.keys(), ...after.current.files.keys()])]
    .filter((path) => before.current.files.get(path) !== after.current.files.get(path))
    .sort();

describe("renameObject", () => {
  it("renames its file, and its name in every event sheet, as one edit", async () => {
    const { open, storage } = await sample({ [LEVEL]: EVENTS, "functions.events": FUNCTIONS });
    const after = renameObject(open, COIN, "Gold coin");
    expect(after.problems).toEqual([]);
    expect(changed(open, after)).toEqual([
      "functions.events",
      "objects/coin.object.json",
      "objects/gold-coin.object.json",
      LEVEL,
    ]);
    expect(after.current.files.get(LEVEL)).toBe(
      EVENTS.replace("(Coin)", '("Gold coin")').replaceAll("do Coin", 'do "Gold coin"'),
    );
    expect(after.current.files.get("functions.events")).toContain('do "Gold coin".destroy()');
    expect(undo(after).current).toBe(open.current);

    await saveProject(after);
    const again = await openProject(storage);
    expect(again.problems).toEqual([]);
    expect(again.current.files.has("objects/coin.object.json")).toBe(false);
    const back = renameObject(again, COIN, "Coin");
    expect(back.current.files).toEqual(open.current.files);
  });

  it.each([
    ["Player", 'already has the name "Player"'],
    ["Keyboard", "built-in of events"],
    ["?", "Latin letter"],
  ])("refuses the name %s", async (name, message) => {
    const { open } = await sample();
    expect(() => renameObject(open, COIN, name)).toThrow(message);
  });

  it("changes only the case of a name, and nothing for the same name", async () => {
    const { open } = await sample();
    expect(renameObject(open, COIN, "Coin")).toBe(open);
    expect(changed(open, renameObject(open, COIN, "COIN"))).toEqual(["objects/coin.object.json"]);
  });

  it("refuses a project with errors", async () => {
    const files = filesWith({ [LEVEL]: "event\n  do Coin.oops()\n" });
    const open = await openProject(memoryStorage(files).storage);
    expect(() => renameObject(open, COIN, "Gem")).toThrow("Fix the errors of the project first");
  });
});

describe("removeObject", () => {
  it("removes it with its instances, which can be undone", async () => {
    const { open } = await sample();
    const after = removeObject(open, COIN);
    expect(after.problems).toEqual([]);
    expect(changed(open, after)).toEqual([
      "objects/coin.object.json",
      "scenes/level-1/instances.jsonl",
    ]);
    const all = after.project?.scenes.flatMap(({ instances }) => instances) ?? [];
    expect(all.length).toBeGreaterThan(0);
    expect(all.some(({ objectId }) => objectId === COIN)).toBe(false);
    expect(undo(after).current).toBe(open.current);
  });

  it("refuses one that events use, and says where", async () => {
    const { open } = await sample({ [LEVEL]: EVENTS, "functions.events": FUNCTIONS });
    expect(() => removeObject(open, COIN)).toThrow(
      `Change them first: ${LEVEL} (lines 3, 4, 7), functions.events (line 2)`,
    );
  });
});

it("changes a project that is not in canonical form, and gives the lines of its files", async () => {
  const loose = EVENTS.replace("  when", "\n\n\n  when");
  const files = filesWith({ [LEVEL]: loose });
  const open = await openProject(memoryStorage(files).storage);
  expect(open.problems.map(({ fixable }) => fixable)).toEqual([true]);
  expect(() => removeObject(open, COIN)).toThrow(`${LEVEL} (lines 6, 7, 10)`);
  const after = renameObject(open, COIN, "Gem");
  expect(after.problems).toEqual([]);
  expect(after.current.files.get(LEVEL)).toContain("do Gem.destroy()");
  expect(after.current.files.has("objects/coin.object.json")).toBe(false);
});

it("says which event a new name breaks", async () => {
  const functions = "function clear(points: number)\n  do Coin.destroy()\n";
  const { open } = await sample({ "functions.events": functions });
  expect(() => renameObject(open, COIN, "points")).toThrow("functions.events, line 1: ");
});

it("lists only the first places when there are many", async () => {
  const lines = "  do Coin.destroy()\n".repeat(12);
  const { open } = await sample({ [LEVEL]: `event k3x9w2a7p1qd\n${lines}` });
  expect(() => removeObject(open, COIN)).toThrow(
    "(lines 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 and 2 more)",
  );
});

describe("changeScene", () => {
  const cave = { name: "Cave", width: 800, height: 600, backgroundColor: "#102030" };

  it("moves its folder and its events, and may make the game start with it", async () => {
    const { open } = await sample({ [LEVEL]: EVENTS });
    const id = sceneId(open, "Level 1");
    const after = changeScene(open, id, cave, false);
    expect(after.problems).toEqual([]);
    expect(changed(open, after)).toEqual([
      "scenes/cave/cave.events",
      "scenes/cave/instances.jsonl",
      "scenes/cave/scene.json",
      "scenes/level-1/instances.jsonl",
      LEVEL,
      "scenes/level-1/scene.json",
    ]);
    expect(after.current.files.get("scenes/cave/cave.events")).toBe(EVENTS);
    expect(after.project?.manifest.startSceneId).toBe(id);

    const other = sceneId(open, "Game Over");
    const started = changeScene(after, other, { ...cave, name: "Game Over" }, true);
    expect(started.project?.manifest.startSceneId).toBe(other);
  });

  it("does nothing when nothing changes, and keeps what redo goes back to", async () => {
    const { open } = await sample();
    const undone = undo(renameObject(open, COIN, "Gem"));
    const scene = undone.project?.scenes[0]?.definition;
    if (scene === undefined) throw new Error("The sample has scenes");
    const { id, name, width, height, backgroundColor } = scene;
    const isStart = undone.project?.manifest.startSceneId === id;
    expect(changeScene(undone, id, { name, width, height, backgroundColor }, isStart)).toBe(undone);
  });

  it("refuses the name of another scene", async () => {
    const { open } = await sample();
    const change = { ...cave, name: "Game over" };
    expect(() => changeScene(open, sceneId(open, "Level 1"), change, false)).toThrow(
      "already has the name",
    );
  });
});

describe("removeScene", () => {
  it("removes its files, but not the scene the game starts with", async () => {
    const { open } = await sample();
    const after = removeScene(open, sceneId(open, "Game Over"));
    expect(after.problems).toEqual([]);
    expect(changed(open, after)).toEqual([
      "scenes/game-over/instances.jsonl",
      "scenes/game-over/scene.json",
    ]);
    expect(() => removeScene(open, sceneId(open, "Level 1"))).toThrow(
      "The game starts with Level 1",
    );
  });

  it("refuses a scene that a replay starts in, and names the replay", async () => {
    const id = sceneId((await sample()).open, "Game Over");
    const replay = { checkpoints: [], hash: "0".repeat(64), inputs: [], sceneId: id, seed: 1 };
    const text = toCanonicalJson({ ...replay, ticks: 10 });
    const { open } = await sample({ "replays/lost.replay.json": text });
    expect(() => removeScene(open, id)).toThrow("Remove them first: replays/lost.replay.json");
  });
});
