import { type JsonValue, toCanonicalJson, type VariableValue } from "@fennec-wge/format";
import { describe, expect, it } from "vitest";
import { addScene } from "./create-project.ts";
import {
  changeGameVariables,
  changeObject,
  changePicture,
  changeScene,
  moveScene,
  type ObjectChange,
  removeObject,
  removeScene,
  renewId,
} from "./manage-project.ts";
import { memoryStorage } from "./memory-storage.fixture.ts";
import { type OpenProject, openProject, saveProject, undo } from "./open-project.ts";
import { sampleFiles } from "./project-files.fixture.ts";
import { changeInstances } from "./scene-edits.ts";
import { freeName, renamedRows, toRows, type VariableRow } from "./variable-rows.ts";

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

/** Opens the texts of an edited project, whose images are those of the sample. */
function reopen(texts: Map<string, string>) {
  const images = [...sampleFiles()].filter(([path]) => path.endsWith(".png"));
  return openProject(
    memoryStorage(new Map<string, Uint8Array<ArrayBuffer> | string>([...texts, ...images])).storage,
  );
}

/** Changes something of the coin, or of another object, and keeps the rest. */
function change(open: OpenProject, values: Partial<ObjectChange>, id = COIN): OpenProject {
  const object = open.project?.objects.find((candidate) => candidate.id === id);
  if (object === undefined) throw new Error("The sample has this object");
  const { name, folder, properties, behaviors, variables } = object;
  return changeObject(open, id, {
    name,
    folder,
    properties,
    behaviors,
    variables: toRows(variables),
    ...values,
  });
}
const renameObject = (open: OpenProject, id: string, name: string) => change(open, { name }, id);

const sceneId = ({ project }: OpenProject, name: string) =>
  project?.scenes.find(({ definition }) => definition.name === name)?.definition.id ?? "";

/** The paths of the files an edit writes or removes. */
const changed = (before: OpenProject, after: OpenProject) =>
  [...new Set([...before.current.files.keys(), ...after.current.files.keys()])]
    .filter((path) => before.current.files.get(path) !== after.current.files.get(path))
    .sort();

describe("changeObject", () => {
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

const row = (from: string | undefined, name: string, value: VariableValue): VariableRow => ({
  key: name,
  from,
  name,
  value,
});

describe("the variables of an object", () => {
  /** The coin with two variables, and one instance with its own values. */
  async function withVariables() {
    const { open } = await sample();
    const worth = change(open, {
      variables: [row(undefined, "worth", 1), row(undefined, "label", "")],
    });
    const level = worth.project?.scenes.find(({ definition }) => definition.name === "Level 1");
    const instance = level?.instances.find(({ objectId }) => objectId === COIN);
    if (level === undefined || instance === undefined) throw new Error("The sample has a coin");
    const own = new Map([[instance.id, { variables: { worth: 5, label: "big" } }]]);
    const files = new Map(changeInstances(worth, level.definition.id, own).current.files);
    files.set(
      LEVEL,
      EVENTS.replace("  do Coin.destroy()", "  do Coin.worth += 1\n  do Coin.destroy()"),
    );
    const changed = await reopen(files);
    expect(changed.problems).toEqual([]);
    const ownOf = (after: OpenProject) =>
      after.project?.scenes
        .flatMap(({ instances }) => instances)
        .find(({ id }) => id === instance.id)?.variables;
    return { open: changed, ownOf };
  }

  it("renames them in events and instances, two names at once too", async () => {
    const { open, ownOf } = await withVariables();
    const after = change(open, {
      variables: [row("worth", "label", 1), row("label", "worth", "")],
    });
    expect(after.problems).toEqual([]);
    expect(after.current.files.get(LEVEL)).toContain("do Coin.label += 1");
    expect(ownOf(after)).toEqual({ label: 5, worth: "big" });
  });

  it("refuses to remove one that events use, and says where", async () => {
    const { open } = await withVariables();
    expect(() => change(open, { variables: [row("label", "label", "")] })).toThrow(
      `${LEVEL}, line 4: The object "Coin" has no variable named "worth"`,
    );
  });

  it("takes the own values of instances away with a variable, or with its type", async () => {
    const { open, ownOf } = await withVariables();
    expect(ownOf(change(open, { variables: [row("worth", "worth", 1)] }))).toEqual({ worth: 5 });
    const typed = [row("worth", "worth", 1), row("label", "label", true)];
    expect(ownOf(change(open, { variables: typed }))).toEqual({ worth: 5 });
  });

  it("refuses the name of one removed in the same edit", () => {
    const rows = [{ key: "a", from: "a", name: "b", value: 0 }];
    expect(() => renamedRows(rows, ["a", "b"])).toThrow('"b" is the name of one you removed');
    expect(renamedRows(rows, ["a"])).toEqual(new Map([["a", "b"]]));
  });

  it("refuses two of the same name", async () => {
    const { open } = await sample();
    const variables = [row(undefined, "worth", 1), row(undefined, "worth", 2)];
    expect(() => change(open, { variables })).toThrow('Two variables are named "worth"');
  });
});

describe("the animations of an object", () => {
  const PLAYS = 'event k3x9w2a7p1qd\n  do Player.playAnimation("run")\n';

  /** The player with its animations under other names, or without. */
  function rename(open: OpenProject, names: Record<string, string>, isRename: boolean) {
    const player = open.project?.objects.find(({ name }) => name === "Player");
    if (player === undefined) throw new Error("The sample has a player");
    const { animations, startAnimation } = player.properties as {
      animations: Record<string, JsonValue>;
      startAnimation: string;
    };
    const properties = {
      animations: Object.fromEntries(
        Object.entries(animations).map(([name, value]) => [names[name] ?? name, value]),
      ),
      startAnimation: names[startAnimation] ?? startAnimation,
    };
    const renamedAnimations = new Map(isRename ? Object.entries(names) : []);
    return change(open, { properties, renamedAnimations }, player.id);
  }

  it("renames them in events", async () => {
    const { open } = await sample({ [LEVEL]: PLAYS });
    const after = rename(open, { run: "sprint" }, true);
    expect(after.problems).toEqual([]);
    expect(after.current.files.get(LEVEL)).toBe(PLAYS.replace("run", "sprint"));
  });

  it("refuses to take away one that events play", async () => {
    const { open } = await sample({ [LEVEL]: PLAYS });
    expect(() => rename(open, { run: "sprint" }, false)).toThrow(`${LEVEL}, line 2: `);
  });
});

describe("the variables of a scene and of the game", () => {
  it("are renamed where events read them", async () => {
    const { open } = await sample();
    const id = sceneId(open, "Level 1");
    const scene = open.project?.scenes.find(({ definition }) => definition.id === id)?.definition;
    if (scene === undefined) throw new Error("The sample has this scene");
    const { name, width, height, backgroundColor } = scene;
    const settings = { name, width, height, backgroundColor };
    const rows = [...toRows(scene.variables), row(undefined, "goal", 3)];
    const game = toRows(open.project?.manifest.variables ?? {});
    const declared = changeGameVariables(changeScene(open, id, settings, true, rows), [
      ...game,
      row(undefined, "best", 0),
    ]);
    const files = new Map(declared.current.files);
    files.set(LEVEL, "event k3x9w2a7p1qd\n  do game.best = scene.goal\n");
    files.set("functions.events", "function clear()\n  do game.best = 0\n");
    const before = await reopen(files);
    expect(before.problems).toEqual([]);

    const goal = [...toRows(scene.variables), row("goal", "target", 3)];
    const after = changeGameVariables(changeScene(before, id, settings, true, goal), [
      ...game,
      row("best", "record", 0),
    ]);
    expect(after.problems).toEqual([]);
    expect(after.current.files.get(LEVEL)).toContain("do game.record = scene.target");
    expect(after.current.files.get("functions.events")).toContain("do game.record = 0");
    expect(() => changeGameVariables(before, game)).toThrow('no variable named "best"');
  });

  it("get a name that is free", () => {
    expect(freeName([], "score")).toBe("score");
    expect(freeName([row(undefined, "score", 0)], "score")).toBe("score2");
  });
});

describe("removeObject", () => {
  it("removes it with its instances, which can be undone", async () => {
    const { open } = await sample();
    const after = removeObject(open, COIN);
    expect(after.problems).toEqual([]);
    expect(changed(open, after)).toEqual([
      // Its folder stays, now empty.
      "folders/items.folder.json",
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

const cave = { name: "Cave", width: 800, height: 600, backgroundColor: "#102030" };

const namesOf = (open: OpenProject) =>
  open.project?.scenes.map(({ definition }) => definition.name);

describe("changeScene", () => {
  it("moves its folder and its events, and may make the game start with it", async () => {
    const { open } = await sample({ [LEVEL]: EVENTS });
    const id = sceneId(open, "Level 1");
    const after = changeScene(open, id, cave, false, []);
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
    expect(namesOf(after)).toEqual(["Cave", "Game Over"]);

    const other = sceneId(open, "Game Over");
    const started = changeScene(after, other, { ...cave, name: "Game Over" }, true, []);
    expect(namesOf(started)).toEqual(["Game Over", "Cave"]);
  });

  it("does nothing when nothing changes, and keeps what redo goes back to", async () => {
    const { open } = await sample();
    const undone = undo(renameObject(open, COIN, "Gem"));
    const scene = undone.project?.scenes[0]?.definition;
    if (scene === undefined) throw new Error("The sample has scenes");
    const { id, name, width, height, backgroundColor, variables } = scene;
    expect(
      changeScene(undone, id, { name, width, height, backgroundColor }, true, toRows(variables)),
    ).toBe(undone);
  });

  it("refuses the name of another scene", async () => {
    const { open } = await sample();
    const change = { ...cave, name: "Game over" };
    expect(() => changeScene(open, sceneId(open, "Level 1"), change, false, [])).toThrow(
      "already has the name",
    );
  });
});

describe("moveScene", () => {
  const scene = (name: string, order: number) => ({ name, order });
  /** The sample, with the order of its two scenes and more scenes after them. */
  const withOrders = async (first: number, second: number, more: readonly string[] = []) => {
    const orders = { "scenes/level-1/scene.json": first, "scenes/game-over/scene.json": second };
    const files = sampleFiles();
    const texts = Object.entries(orders).map(([path, order]) => {
      const text = new TextDecoder().decode(files.get(path));
      return [path, text.replace(/"order": \d+/, `"order": ${order}`)];
    });
    const { open } = await sample(Object.fromEntries(texts));
    return more.reduce((now, name) => addScene(now, { ...cave, name }), open);
  };
  const ordersOf = (open: OpenProject) =>
    open.project?.scenes.map(({ definition: { name, order } }) => scene(name, order));

  it("changes the order of that scene only", async () => {
    const open = await withOrders(1, 2, ["Cave"]);
    const id = sceneId(open, "Cave");
    const between = moveScene(open, id, 1);
    expect(ordersOf(between)).toEqual([
      scene("Level 1", 1),
      scene("Cave", 1.5),
      scene("Game Over", 2),
    ]);
    expect(changed(open, between)).toEqual(["scenes/cave/scene.json"]);
    expect(ordersOf(moveScene(open, id, 0))?.[0]).toEqual(scene("Cave", 0));
    const last = moveScene(open, sceneId(open, "Level 1"), 2);
    expect(ordersOf(last)?.[2]).toEqual(scene("Level 1", 4));
  });

  it("numbers all the scenes again when no number is left between two", async () => {
    const open = await withOrders(1, 1, ["Cave"]);
    expect(ordersOf(moveScene(open, sceneId(open, "Cave"), 1))).toEqual([
      scene("Level 1", 1),
      scene("Cave", 2),
      scene("Game Over", 3),
    ]);
  });

  it("does nothing past the ends", async () => {
    const open = await withOrders(1, 2);
    expect(moveScene(open, sceneId(open, "Level 1"), -1)).toBe(open);
    expect(moveScene(open, sceneId(open, "Game Over"), 2)).toBe(open);
  });
});

describe("removeScene", () => {
  it("removes its files, and even the last scene, with a warning", async () => {
    const { open } = await sample();
    const after = removeScene(open, sceneId(open, "Game Over"));
    expect(after.problems).toEqual([]);
    expect(changed(open, after)).toEqual([
      "scenes/game-over/instances.jsonl",
      "scenes/game-over/scene.json",
    ]);
    const none = removeScene(after, sceneId(open, "Level 1"));
    expect(none.problems.map(({ code }) => code)).toEqual(["no-scene"]);
    expect(namesOf(addScene(none, cave))).toEqual(["Cave"]);
  });

  it("refuses a scene that a replay starts in, and names the replay", async () => {
    const id = sceneId((await sample()).open, "Game Over");
    const replay = { checkpoints: [], hash: "0".repeat(64), inputs: [], sceneId: id, seed: 1 };
    const text = toCanonicalJson({ ...replay, ticks: 10 });
    const { open } = await sample({ "replays/lost.replay.json": text });
    expect(() => removeScene(open, id)).toThrow("Remove them first: replays/lost.replay.json");
  });
});

describe("changePicture", () => {
  const manifestOf = ({ project }: OpenProject) => project?.manifest;
  const picture = {
    name: "Fennec.PNG",
    content: new Blob([sampleFiles().get("assets/sprites/fennec.png") ?? ""]),
  };

  it("adds the image and names it, as one step to undo", async () => {
    const { open } = await sample();
    const once = await changePicture(open, { picture, isAutomatic: true });
    expect(manifestOf(once)?.picture).toBe("assets/fennec.png");
    expect(once.problems).toEqual([]);
    expect(manifestOf(undo(once))).toEqual(manifestOf(open));
    expect(undo(once).current.images.has("assets/fennec.png")).toBe(false);
    // Another picture never replaces an image of the project.
    const twice = await changePicture(once, { picture, isAutomatic: true });
    expect(manifestOf(twice)?.picture).toBe("assets/fennec-2.png");
    const saved = await saveProject(twice);
    expect(manifestOf(saved)?.picture).toBe("assets/fennec-2.png");
  });

  it("goes back to the automatic one, or to none", async () => {
    const { open } = await sample();
    const chosen = await changePicture(open, { picture, isAutomatic: true });
    const removed = await changePicture(chosen, { picture: "none", isAutomatic: true });
    expect(manifestOf(removed)).toEqual(manifestOf(open));
    const off = await changePicture(chosen, { picture: "kept", isAutomatic: false });
    expect(manifestOf(off)).toMatchObject({
      picture: "assets/fennec.png",
      automaticPicture: false,
    });
  });
});

describe("renewId", () => {
  it("changes the ID and nothing else", async () => {
    const { open } = await sample();
    const copy = renewId(open);
    const before = open.project?.manifest;
    expect(copy.project?.manifest.id).not.toBe(before?.id);
    expect({ ...copy.project?.manifest, id: before?.id }).toEqual(before);
  });
});
