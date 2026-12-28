import { parseEventSheet } from "@fennec-wge/compiler";
import { describe, expect, it } from "vitest";
import { editSheet } from "./event-sheets.ts";
import { memoryStorage } from "./memory-storage.fixture.ts";
import { openProject } from "./open-project.ts";
import { gameToPlay } from "./play-game.ts";
import { readPlayMessage } from "./play-message.ts";

const LEVEL = "scenes/level-1/level-1.events";

/** The sample open, with these events in its first level. */
async function sample(events?: string) {
  const { storage, blobs } = memoryStorage();
  if (events !== undefined) blobs.set(LEVEL, new Blob([events]));
  const open = await openProject(storage);
  const find = (name: string) =>
    open.project?.scenes.find(({ definition }) => definition.name === name)?.definition.id ?? "";
  return { open, level: find("Level 1"), gameOver: find("Game Over") };
}

describe("gameToPlay", () => {
  it("gives the scene, its images and its events as JavaScript", async () => {
    const { open, level } = await sample("event\n  do Coin.destroy()\n");
    const game = gameToPlay(open, level);
    expect(game.sceneId).toBe(level);
    expect(game.project).toBe(open.project);
    expect([...game.images.keys()]).toContain("assets/sprites/fennec.png");
    expect(game.events).toContain("export function createEventSystem(library) {");
  });

  it("plays edits that are not saved", async () => {
    const { open, level } = await sample();
    const events = parseEventSheet("event\n  do Coin.destroy()\n").sheet;
    const edited = editSheet(open, level, () => events);
    expect(gameToPlay(open, level).events).not.toContain("destroy");
    expect(gameToPlay(edited, level).events).toContain("destroy");
  });

  it("plays a scene without events", async () => {
    const { open, gameOver } = await sample();
    expect(gameToPlay(open, gameOver).events).toBeUndefined();
  });

  it("refuses a project with errors", async () => {
    const { open, level } = await sample("event\n  do Nobody.destroy()\n");
    expect(() => gameToPlay(open, level)).toThrow("Fix the errors of the project first");
  });
});

describe("readPlayMessage", () => {
  it("reads what the page of a game says, and nothing else", () => {
    expect(readPlayMessage({ type: "ready", more: 1 })).toEqual({ type: "ready" });
    expect(readPlayMessage({ type: "running" })).toEqual({ type: "running" });
    expect(readPlayMessage({ type: "stopped", reason: "No" })).toEqual({
      type: "stopped",
      reason: "No",
    });
    for (const other of [null, "ready", 1, {}, { type: "save" }, { type: "stopped" }]) {
      expect(readPlayMessage(other)).toBeUndefined();
    }
  });

  it("cuts a very long reason", () => {
    const message = readPlayMessage({ type: "stopped", reason: "a".repeat(1_000_000) });
    expect(message?.type === "stopped" && message.reason.length).toBe(1000);
  });
});
