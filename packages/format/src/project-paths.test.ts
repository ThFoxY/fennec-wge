import { describe, expect, it } from "vitest";
import { classifyPath, eventsPathIn, objectPath, scenePaths } from "./project-paths.ts";

describe("objectPath and scenePaths", () => {
  it("name files after the slug of the entity", () => {
    expect(objectPath("PlayerShip")).toBe("objects/player-ship.object.json");
    expect(scenePaths("Level 1")).toEqual({
      folder: "scenes/level-1",
      scene: "scenes/level-1/scene.json",
      instances: "scenes/level-1/instances.jsonl",
      events: "scenes/level-1/level-1.events",
    });
  });

  it("finds the event sheet of a scene folder", () => {
    expect(eventsPathIn("scenes/boss")).toBe("scenes/boss/boss.events");
  });
});

describe("classifyPath", () => {
  it.each([
    ["fennec.json", { kind: "manifest" }],
    [".gitignore", { kind: "generated" }],
    [".gitattributes", { kind: "generated" }],
    ["objects/player.object.json", { kind: "object" }],
    ["scenes/level-1/scene.json", { kind: "scene", folder: "scenes/level-1" }],
    ["scenes/level-1/instances.jsonl", { kind: "instances", folder: "scenes/level-1" }],
    ["scenes/level-1/level-1.events", { kind: "events", folder: "scenes/level-1" }],
    ["objects/.object.json", { kind: "unknown" }],
    ["objects/player.json", { kind: "unknown" }],
    ["objects/enemies/bat.object.json", { kind: "unknown" }],
    ["scenes/level-1/other.events", { kind: "unknown" }],
    ["scenes/Level-1/level-1.events", { kind: "events", folder: "scenes/Level-1" }],
    ["scenes/level-1/notes.txt", { kind: "unknown" }],
    ["scenes/scene.json", { kind: "unknown" }],
    ["scenes/a/b/scene.json", { kind: "unknown" }],
    ["assets/sprites/player.png", { kind: "other" }],
    ["README.md", { kind: "other" }],
    ["sub/fennec.json", { kind: "other" }],
  ])("%s", (path, kind) => {
    expect(classifyPath(path)).toEqual(kind);
  });
});
