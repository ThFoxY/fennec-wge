import type { EventProvider, ObjectType } from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import type { EventSheetContext } from "./check-names.ts";
import { findObjectReferences, renameObjectInSheet } from "./object-references.ts";

/** A dot whose condition takes an object, then a string. */
const DOT: ObjectType<null> = {
  type: "test.dot",
  parse: () => ({ ok: true, properties: null }),
  create: () => {},
  conditions: {
    touches: {
      description: "Does it touch the other object?",
      parameters: [
        { name: "other", type: "object", description: "The other object." },
        { name: "side", type: "string", description: "On which side." },
      ],
      pairs: () => [],
    },
  },
};

const CLOCK: EventProvider = {
  name: "Clock",
  description: "The clock.",
  conditions: {
    sees: {
      description: "Is there one?",
      parameters: [{ name: "object", type: "object", description: "The object." }],
      test: () => true,
    },
  },
};

const objects = (...names: string[]): EventSheetContext => ({
  objects: names.map((name) => ({ id: name, name, type: "test.dot" })),
  objectTypes: [DOT],
  providers: [CLOCK],
});

const CONTEXT = objects("Coin", "Hero", "Big coin");

const SHEET = `# Coin is only a word here.
event k3x9w2a7p1qd "Collect a Coin"
  for each Coin
  when Coin.touches(Hero, "Coin")
  or not "Big coin".touches(Coin, "left")
  when -(Coin.x() + 1) < scene.Coin
  when Clock.sees(Coin)
  # The Coin goes.
  do Coin.rank += Coin.rank
  do Coin.Platform.stop()
  do addScore(Coin.value)

  disabled event q8m2c5v0b7ne
    do Coin.say("Coin")

function worth(points: number): number
  when Hero.touches(Coin, "left")
  return Coin.value * points
`;

const RENAMED = `# Coin is only a word here.
event k3x9w2a7p1qd "Collect a Coin"
  for each "Gold coin"
  when "Gold coin".touches(Hero, "Coin")
  or not "Big coin".touches("Gold coin", "left")
  when -("Gold coin".x() + 1) < scene.Coin
  when Clock.sees("Gold coin")
  # The Coin goes.
  do "Gold coin".rank += "Gold coin".rank
  do "Gold coin".Platform.stop()
  do addScore("Gold coin".value)

  disabled event q8m2c5v0b7ne
    do "Gold coin".say("Coin")

function worth(points: number): number
  when Hero.touches("Gold coin", "left")
  return "Gold coin".value * points
`;

describe("findObjectReferences", () => {
  it("finds each place, sub-events, disabled events and functions included", () => {
    const lines = findObjectReferences(SHEET, "Coin", CONTEXT).map(({ line }) => line);
    expect(lines.toSorted((a, b) => a - b)).toEqual([3, 4, 5, 6, 7, 9, 9, 10, 11, 14, 17, 18]);
    expect(findObjectReferences(SHEET, "Big coin", CONTEXT)).toEqual([{ line: 5, column: 10 }]);
    expect(findObjectReferences(SHEET, "coin", CONTEXT)).toEqual([]);
  });

  it("does not take a built-in for an object of the same name", () => {
    expect(findObjectReferences(SHEET, "Clock", objects("Clock", "Coin"))).toEqual([]);
  });
});

describe("renameObjectInSheet", () => {
  it("changes the names and nothing else, with quotes only where they are needed", () => {
    expect(renameObjectInSheet(SHEET, "Coin", "Gold coin", CONTEXT)).toBe(RENAMED);
    const after = objects("Gold coin", "Hero", "Big coin");
    expect(renameObjectInSheet(RENAMED, "Gold coin", "Coin", after)).toBe(SHEET);
  });

  it("leaves a sheet without the object as it is, even when it is not in canonical form", () => {
    const text = "event\n  do   Hero.stop()\n";
    expect(renameObjectInSheet(text, "Coin", "Gem", CONTEXT)).toBe(text);
  });

  it("refuses a sheet it cannot read whole", () => {
    const text = "event\n  do Coin.x()\n  oops\n";
    expect(() => renameObjectInSheet(text, "Coin", "Gem", CONTEXT)).toThrow("syntax mistakes");
  });
});
