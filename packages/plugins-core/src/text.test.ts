import { createGame, type Game, type GameData, Label, Position } from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import { CounterObject, CounterValue, TextObject } from "./text.ts";

const NO_IMAGES = { images: new Map() };

function data(type: string, properties: GameData["objects"][number]["properties"]): GameData {
  return {
    manifest: {
      name: "Test",
      startSceneId: "scene0000001",
      settings: { width: 100, height: 100, textureFiltering: "pixel" },
    },
    objects: [{ id: "label0000001", name: "Score", type, properties }],
    scenes: [
      {
        definition: {
          id: "scene0000001",
          name: "Main",
          width: 100,
          height: 100,
          backgroundColor: "#000000",
          layers: [{ id: "layer0000001", name: "HUD", followsCamera: false }],
        },
        instances: [
          { id: "instance0001", objectId: "label0000001", layerId: "layer0000001", x: 4, y: 2 },
        ],
      },
    ],
    images: [],
  };
}

function start(
  type: string,
  properties: GameData["objects"][number]["properties"],
): {
  game: Game;
  label: number;
} {
  const game = createGame({
    data: data(type, properties),
    objectTypes: [TextObject, CounterObject],
    seed: 1,
  });
  return { game, label: game.world.query(Position)[0] as number };
}

describe("TextObject", () => {
  it("gives an empty white text of 16 pixels with no properties", () => {
    expect(TextObject.parse({}, NO_IMAGES)).toEqual({
      ok: true,
      properties: { text: "", size: 16, color: "#ffffff" },
    });
  });

  it.each([
    [{ text: 3 }, ["text"], "Expected a text of at most 10000 characters"],
    [{ text: "x".repeat(10_001) }, ["text"], "Expected a text of at most 10000 characters"],
    [{ size: 0 }, ["size"], "Expected a number above 0 and at most 512"],
    [{ size: 513 }, ["size"], "Expected a number above 0 and at most 512"],
    [{ color: "#FFCC00" }, ["color"], 'Expected a color "#rrggbb", lowercase, such as "#ffcc00"'],
    [{ font: "serif" }, [], 'Unknown key "font". Remove it or fix its spelling'],
  ])("rejects %j", (properties, path, message) => {
    expect(TextObject.parse(properties, NO_IMAGES)).toEqual({
      ok: false,
      issues: [{ path, message, code: "invalid-value" }],
    });
  });

  it("shows its text, reads it, and changes it", () => {
    const { game, label } = start("fennec.text", { text: "Hi", size: 24, color: "#ffcc00" });
    expect(game.world.get(label, Label)).toEqual({ text: "Hi", size: 24, color: "#ffcc00" });
    TextObject.actions?.["setText"]?.run(game, label, ["Score: 10"]);
    expect(TextObject.values?.["text"]?.get(game, label, [])).toBe("Score: 10");
    expect(TextObject.values?.["x"]?.get(game, label, [])).toBe(4);
  });
});

describe("CounterObject", () => {
  it("starts at 0, white, 16 pixels, with no properties", () => {
    expect(CounterObject.parse({}, NO_IMAGES)).toEqual({
      ok: true,
      properties: { value: 0, size: 16, color: "#ffffff" },
    });
  });

  it.each([
    [{ value: "3" }, ["value"], "Expected a number"],
    [{ size: -1 }, ["size"], "Expected a number above 0 and at most 512"],
    [{ color: "red" }, ["color"], 'Expected a color "#rrggbb", lowercase, such as "#ffcc00"'],
  ])("rejects %j", (properties, path, message) => {
    expect(CounterObject.parse(properties, NO_IMAGES)).toEqual({
      ok: false,
      issues: [{ path, message, code: "invalid-value" }],
    });
  });

  it("shows its number, and keeps the text in step when it changes", () => {
    const { game, label } = start("fennec.counter", { value: 5 });
    const actions = CounterObject.actions ?? {};
    const value = () => CounterObject.values?.["value"]?.get(game, label, []);
    expect(game.world.get(label, Label)?.text).toBe("5");
    actions["add"]?.run(game, label, [10]);
    expect(value()).toBe(15);
    expect(game.world.get(label, Label)?.text).toBe("15");
    actions["add"]?.run(game, label, [-15.5]);
    expect(game.world.get(label, Label)?.text).toBe("-0.5");
    actions["setValue"]?.run(game, label, [-0]);
    expect(game.world.get(label, Label)?.text).toBe("0");
    actions["setValue"]?.run(game, label, [Number.NaN]);
    expect(game.world.get(label, CounterValue)).toEqual({ value: 0 });
  });
});
