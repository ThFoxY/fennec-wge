import { describe, expect, it } from "vitest";
import {
  folderError,
  folderPathError,
  labelError,
  MAX_NAME_LENGTH,
  nameError,
  slugError,
  toSlug,
} from "./names.ts";

describe("toSlug", () => {
  it.each([
    ["Player", "player"],
    ["PlayerShip", "player-ship"],
    ["playerShip2", "player-ship2"],
    ["HTTPServer", "http-server"],
    ["Level 1", "level-1"],
    ["level_1", "level-1"],
    ["  Big -- Boss!  ", "big-boss"],
    ["Épée de feu", "epee-de-feu"],
    ["Ünïcödé", "unicode"],
    ["Coin2D", "coin2-d"],
    ["プレイヤー", ""],
    ["🦊", ""],
  ])("%j → %j", (name, slug) => {
    expect(toSlug(name)).toBe(slug);
  });
});

describe("labelError", () => {
  it.each(["Background", "Layer 2", "Ψ", "a".repeat(MAX_NAME_LENGTH)])("accepts %j", (label) => {
    expect(labelError(label)).toBeUndefined();
  });

  it.each([
    ["", /empty/],
    ["a".repeat(MAX_NAME_LENGTH + 1), /at most 64/],
    [" Back", /space/],
    ["Back ", /space/],
    ["Back\nground", /control/],
    ["Back\u0000", /control/],
  ])("rejects %j", (label, message) => {
    expect(labelError(label)).toMatch(message);
  });
});

describe("nameError", () => {
  it("accepts a name that gives a slug", () => {
    expect(nameError("Level 1")).toBeUndefined();
  });

  it("rejects an invalid label", () => {
    expect(nameError("")).toMatch(/empty/);
  });

  it.each(["Con", "AUX", "nul", "Com1", "LPT9"])("rejects %j, reserved on Windows", (name) => {
    expect(nameError(name)).toMatch(/Windows reserves/);
  });

  it.each(["Console", "Com10", "Auxiliary"])("accepts %j", (name) => {
    expect(nameError(name)).toBeUndefined();
  });

  it("rejects a name that gives an empty slug", () => {
    expect(nameError("プレイヤー")).toMatch(/Latin letter or digit/);
  });
});

describe("slugError", () => {
  it.each(["a", "moon-garden-2", "2048", "a".repeat(64)])("accepts %j", (slug) => {
    expect(slugError(slug)).toBeUndefined();
  });

  it.each([
    ["", /empty/],
    ["Moon", /only a to z/],
    ["moon--garden", /single hyphens/],
    ["-moon", /only a to z/],
    ["moon/garden", /only a to z/],
    ["..", /only a to z/],
    ["a".repeat(65), /at most 64/],
    ["con", /Windows reserves/],
  ])("rejects %j", (slug, message) => {
    expect(slugError(slug)).toMatch(message);
  });
});

describe("folderError", () => {
  it.each(["", "Enemies", "Enemies/Flying", "Levels/World 1/Bonus"])("accepts %j", (folder) => {
    expect(folderError(folder)).toBeUndefined();
  });

  it.each([
    ["/Enemies", /start or end/],
    ["Enemies/", /start or end/],
    ["Enemies//Flying", /\/\//],
    ["Enemies/ Flying", /part that must not start or end with a space/],
  ])("rejects %j", (folder, message) => {
    expect(folderError(folder)).toMatch(message);
  });
});

describe("folderPathError", () => {
  it.each(["Enemies", "Enemies/Flying", "a/b/c/d/e/f/g/h"])("accepts %j", (path) => {
    expect(folderPathError(path)).toBeUndefined();
  });

  it.each([
    ["", "must not be empty"],
    ["a/b/c/d/e/f/g/h/i", "at most 8 levels"],
    ["Enemies//Flying", '"//"'],
    ["Enemies/!?", "at least one Latin letter or digit"],
    ["Enemies/con", "Windows reserves"],
    ["../objects", "at least one Latin letter or digit"],
  ])("rejects %j", (path, message) => {
    expect(folderPathError(path)).toMatch(message);
  });
});
