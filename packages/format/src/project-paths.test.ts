import { describe, expect, it } from "vitest";
import {
  classifyPath,
  eventsPathIn,
  imageSettingsPath,
  objectPath,
  scenePaths,
} from "./project-paths.ts";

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

  it("puts an image's settings next to it", () => {
    expect(imageSettingsPath("assets/hero.png")).toBe("assets/hero.png.json");
  });
});

describe("classifyPath", () => {
  it.each([
    ["fennec.json", { kind: "manifest" }],
    ["functions.events", { kind: "functions" }],
    ["scenes/functions.events", { kind: "unknown" }],
    [".gitignore", { kind: "generated" }],
    [".gitattributes", { kind: "generated" }],
    ["objects/player.object.json", { kind: "object" }],
    ["folders/enemies.folder.json", { kind: "folder" }],
    ["folders/enemies/flying.folder.json", { kind: "folder" }],
    ["folders/.folder.json", { kind: "unknown" }],
    ["folders/enemies/notes.txt", { kind: "unknown" }],
    ["folders", { kind: "unknown" }],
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
    ["assets/sprites/player.png", { kind: "image" }],
    ["assets/player.PNG", { kind: "image" }],
    ["assets/a/b/c/photo.jpeg", { kind: "image" }],
    ["assets/tiles.jpg", { kind: "image" }],
    ["assets/tiles.webp", { kind: "image" }],
    ["assets/.png", { kind: "other" }],
    [
      "assets/sprites/player.png.json",
      { kind: "image-settings", image: "assets/sprites/player.png" },
    ],
    ["assets/player.PNG.json", { kind: "image-settings", image: "assets/player.PNG" }],
    ["assets/sprites/player.json", { kind: "other" }],
    ["assets/music.ogg", { kind: "other" }],
    ["assets", { kind: "other" }],
    ["sprites/player.png", { kind: "other" }],
    ["README.md", { kind: "other" }],
    ["sub/fennec.json", { kind: "other" }],
  ])("%s", (path, kind) => {
    expect(classifyPath(path)).toEqual(kind);
  });
});
