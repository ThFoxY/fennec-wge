import type { EventProvider, JsonValue, ObjectType } from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import type { EventSheetContext } from "./check-names.ts";
import { checkEventSheet } from "./compile.ts";
import { findObjectReferences, renameInSheet } from "./object-references.ts";

/** A dot whose condition takes an object, then a string, and whose action takes a mood. */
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
  actions: {
    show: {
      description: "Shows a mood.",
      parameters: [
        { name: "mood", type: "string", description: "The mood.", keysOf: "moods" },
        { name: "title", type: "string", description: "A title." },
      ],
      run: () => {},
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

describe("renameInSheet", () => {
  it("changes the names and nothing else, with quotes only where they are needed", () => {
    expect(renameInSheet(SHEET, { object: { name: "Coin", to: "Gold coin" } }, CONTEXT)).toBe(
      RENAMED,
    );
    const after = objects("Gold coin", "Hero", "Big coin");
    expect(renameInSheet(RENAMED, { object: { name: "Gold coin", to: "Coin" } }, after)).toBe(
      SHEET,
    );
  });

  it("leaves a sheet without the object as it is, even when it is not in canonical form", () => {
    const text = "event\n  do   Hero.stop()\n";
    expect(renameInSheet(text, { object: { name: "Coin", to: "Gem" } }, CONTEXT)).toBe(text);
  });

  it("refuses a sheet it cannot read whole", () => {
    const text = "event\n  do Coin.x()\n  oops\n";
    expect(() => renameInSheet(text, { object: { name: "Coin", to: "Gem" } }, CONTEXT)).toThrow(
      "syntax mistakes",
    );
  });

  it("renames variables of an object, of the scene and of the game, all at once", () => {
    const sheet = `event
  when Coin.worth > scene.worth
  do Coin.worth += Hero.worth + game.worth
  do Coin.rank = scene.rank
  do Coin.show("worth", "worth")
`;
    const renames = {
      object: {
        name: "Coin",
        to: "Gem",
        variables: new Map([
          ["worth", "rank"],
          ["rank", "worth"],
        ]),
      },
      sceneVariables: new Map([["worth", "goal"]]),
      gameVariables: new Map([["worth", "best"]]),
    };
    expect(renameInSheet(sheet, renames, CONTEXT)).toBe(`event
  when Gem.rank > scene.goal
  do Gem.rank += Hero.worth + game.best
  do Gem.worth = scene.rank
  do Gem.show("worth", "worth")
`);
  });

  it("renames a key of a property where the plugin expects one, for this object only", () => {
    const sheet = `event
  do Coin.show("happy", "happy")
  do Coin.show((("happy")), "happy")
  do Hero.show("happy", "happy")

  disabled event q8m2c5v0b7ne
    do Coin.show("happy", "happy")
`;
    const keys = { moods: new Map([["happy", "glad"]]) };
    expect(renameInSheet(sheet, { object: { name: "Coin", keys } }, CONTEXT)).toBe(`event
  do Coin.show("glad", "happy")
  do Coin.show((("glad")), "happy")
  do Hero.show("happy", "happy")

  disabled event q8m2c5v0b7ne
    do Coin.show("glad", "happy")
`);
  });
});

describe("a parameter with keysOf", () => {
  const check = (text: string, properties?: Record<string, JsonValue>) =>
    checkEventSheet(text, {
      ...CONTEXT,
      objects: [{ id: "coin", name: "Coin", type: "test.dot", ...(properties && { properties }) }],
    }).issues;

  it("accepts the keys of the object's property only", () => {
    const moods = { happy: {}, sad: {} };
    expect(check('event\n  do Coin.show("sad", "Any")\n', { moods })).toEqual([]);
    expect(check('event\n  do Coin.show("sda", "Any")\n', { moods })).toMatchObject([
      {
        line: 2,
        column: 16,
        message: 'The value for mood must be one of "happy", "sad", the moods of Coin',
      },
    ]);
  });

  it("keeps the message short, whatever the project holds, and refuses inherited names", () => {
    const names = [
      "m".repeat(100_000),
      ...Array.from({ length: 50 }, (_, index) => `mood${index}`),
    ];
    const moods = Object.fromEntries(names.map((name) => [name, {}]));
    const [issue] = check('event\n  do Coin.show("constructor", "Any")\n', { moods });
    expect(issue?.message).toMatch(/^The value for mood must be one of "m{64}…", "mood0", /);
    expect(issue?.message).toMatch(/"mood8" and 41 more, the moods of Coin$/);
  });

  it("checks a name in parentheses too", () => {
    expect(check('event\n  do Coin.show(("sda"), "Any")\n', { moods: { sad: {} } })).toHaveLength(
      1,
    );
  });

  it("accepts anything when the property is not known, or the value is computed", () => {
    expect(check('event\n  do Coin.show("sda", "Any")\n')).toEqual([]);
    expect(check('event\n  do Coin.show("s" + "da", "Any")\n', { moods: {} })).toEqual([]);
  });
});
