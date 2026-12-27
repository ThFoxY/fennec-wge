import { stripTypeScriptTypes } from "node:module";
import {
  type BehaviorType,
  createGame,
  type EventProvider,
  type EventSystemFactory,
  type Game,
  type GameData,
  type ObjectType,
  Position,
} from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import type { EventSheetContext } from "./check-names.ts";
import { compileEventSheet } from "./compile.ts";
import { formatEventSheet } from "./format-sheet.ts";
import { parseEventSheet } from "./parse.ts";

const x = (game: Game, entity: number): number => game.world.get(entity, Position)?.x ?? 0;

/** A dot that can touch others: within 5 pixels along x. */
const DOT: ObjectType<null> = {
  type: "test.dot",
  parse: () => ({ ok: true, properties: null }),
  create: () => {},
  conditions: {
    touches: {
      description: "Is it within reach of the other object?",
      parameters: [
        { name: "other", type: "object", description: "The other object." },
        { name: "reach", type: "number", description: "How far, in pixels." },
      ],
      pairs: function* (game, owners, others, [reach]) {
        for (const owner of owners) {
          for (const other of others) {
            if (Math.abs(x(game, owner) - x(game, other)) <= (reach as number)) {
              yield [owner, other];
            }
          }
        }
      },
    },
  },
  actions: {
    destroy: {
      description: "Destroys it.",
      parameters: [],
      run: (game, entity) => {
        game.world.destroy(entity);
      },
    },
  },
};

/** Wings: an action that moves the dot up its x, and a value and a condition. */
const WINGS: BehaviorType<null> = {
  type: "test.wings",
  parse: () => ({ ok: true, properties: null }),
  create: () => {},
  conditions: {
    isFar: {
      description: "Is it right of 50?",
      parameters: [],
      test: (game, entity) => x(game, entity) > 50,
    },
  },
  actions: {
    flap: {
      description: "Moves it right.",
      parameters: [{ name: "distance", type: "number", description: "How far." }],
      run: (game, entity, [distance]) => {
        const position = game.world.get(entity, Position);
        if (position !== undefined) position.x += distance as number;
      },
    },
  },
  values: {
    reach: {
      description: "Its x.",
      parameters: [],
      returns: "number",
      get: (game, entity) => x(game, entity),
    },
  },
};

const KEYS: EventProvider = { name: "Keys", description: "Test keys." };

const OBJECTS = [
  {
    id: "bird00000001",
    name: "Bird",
    type: "test.dot",
    behaviors: [
      { name: "Wings", type: "test.wings", properties: {} },
      { name: "Fins", type: "test.fins", properties: {} },
    ],
  },
  { id: "seed00000001", name: "Seed", type: "test.dot" },
];
const CONTEXT: EventSheetContext = {
  objects: OBJECTS,
  objectTypes: [DOT],
  behaviorTypes: [WINGS],
  providers: [KEYS],
};
const PATH = "scenes/main/main.events";

const DATA: GameData = {
  manifest: {
    name: "Test",
    startSceneId: "scene0000001",
    settings: { width: 100, height: 100, textureFiltering: "pixel" },
  },
  objects: OBJECTS.map((object) => ({
    ...object,
    properties: {},
    behaviors: object.behaviors?.filter((behavior) => behavior.type === "test.wings") ?? [],
  })),
  scenes: [
    {
      definition: {
        id: "scene0000001",
        name: "Main",
        width: 100,
        height: 100,
        backgroundColor: "#000000",
        layers: [{ id: "layer0000001", name: "Main" }],
      },
      instances: [
        ["bird00000001", 0],
        ["bird00000001", 40],
        ["seed00000001", 3],
        ["seed00000001", 80],
      ].map(([objectId, position], index) => ({
        id: `instance000${index}`,
        objectId: objectId as string,
        layerId: "layer0000001",
        x: position as number,
        y: 0,
      })),
    },
  ],
  images: [],
};

function issuesOf(text: string): string[] {
  return compileEventSheet(text, { ...CONTEXT, path: PATH }).issues.map(
    (issue) => `${issue.line}:${issue.column} ${issue.message}`,
  );
}

async function play(text: string): Promise<Game> {
  const options = { ...CONTEXT, path: PATH };
  const result = compileEventSheet(text, options);
  expect(result.issues).toEqual([]);
  const javascript = stripTypeScriptTypes(result.code as string);
  // JavaScript is the same module without its types.
  const { code } = compileEventSheet(text, { ...options, language: "javascript" });
  expect(code?.replace(/\s/g, "")).toBe(javascript.replace(/\s/g, ""));
  const module = (await import(
    /* @vite-ignore */ `data:text/javascript,${encodeURIComponent(javascript)}`
  )) as { createEventSystem: EventSystemFactory };
  const game = createGame({
    data: DATA,
    objectTypes: [DOT],
    behaviorTypes: [WINGS],
    providers: [KEYS],
    seed: 1,
    events: module.createEventSystem,
  });
  game.step();
  return game;
}

const xs = (game: Game): number[] =>
  game.world.query(Position).map((entity) => game.world.get(entity, Position)?.x ?? 0);

describe("behavior members in event sheets", () => {
  it("writes them in one canonical way", () => {
    const text =
      'event\n  when "Bird".Wings.isFar( )\n  do Bird.Wings.flap( Bird.Wings.reach() )\n';
    const parsed = parseEventSheet(text);
    expect(parsed.issues).toEqual([]);
    expect(formatEventSheet(parsed.sheet)).toBe(
      "event\n  when Bird.Wings.isFar()\n  do Bird.Wings.flap(Bird.Wings.reach())\n",
    );
  });

  it.each([
    [
      "do Bird.Wings.flap",
      "2:21 A behavior has no variables: write flap() for its condition, action or value",
    ],
    [
      "do Bird.Wings.Flap(1)",
      "2:17 Expected a condition, an action or a value of Wings after the dot: a camelCase name, such as Bird.Wings.isMoving()",
    ],
    [
      "do Bird.Wings.(1)",
      "2:17 Expected a condition, an action or a value of Wings after the dot: a camelCase name, such as Bird.Wings.isMoving()",
    ],
  ])("reports the syntax mistake in %s", (line, message) => {
    expect(issuesOf(`event\n  ${line}`)).toEqual([message]);
  });

  it.each([
    [
      "do Bird.Feet.walk()",
      '2:11 The object "Bird" has no behavior named Feet. Its behaviors: Wings, Fins',
    ],
    [
      "do Seed.Wings.flap(1)",
      '2:11 The object "Seed" has no behavior named Wings. It has no behaviors: add them in its .object.json',
    ],
    [
      "do Bird.Fins.swim()",
      '2:11 The behavior Fins of "Bird" has the type test.fins, which no plugin gives here, so its conditions, actions and values are unknown',
    ],
    ["do Keys.Wings.flap(1)", "2:11 Keys is a built-in, which has no behaviors: write Keys.flap()"],
    [
      "do Bird.Wings.fly()",
      '2:17 The behavior Wings of "Bird" (test.wings) has no action named "fly". Its actions: flap',
    ],
    [
      "do Bird.Wings.isFar()",
      '2:17 The behavior Wings of "Bird" (test.wings) has no action named "isFar": isFar is a condition, written after when',
    ],
    ["do Bird.Wings.flap()", "2:21 Bird.Wings.flap takes 1 value (distance), not 0"],
  ])("checks %s", (line, message) => {
    expect(issuesOf(`event\n  ${line}`)).toEqual([message]);
  });

  it("runs a behavior's conditions, actions and values on the picked instances", async () => {
    const game = await play(
      [
        "event",
        "  when Bird.Wings.isFar()",
        "  or Bird.Wings.reach() = 0",
        "  do Bird.Wings.flap(Bird.Wings.reach() + 5)",
      ].join("\n"),
    );
    // Birds at 0 and 40: only the one at 0 has reach 0; seeds stay.
    expect(xs(game)).toEqual([5, 40, 3, 80]);
  });
});

describe("pair conditions", () => {
  it("pick both sides, so that both can be destroyed", async () => {
    const game = await play(
      ["event", "  when Bird.touches(Seed, 5)", "  do Bird.destroy()", "  do Seed.destroy()"].join(
        "\n",
      ),
    );
    // The bird at 0 and the seed at 3 touch; the others stay.
    expect(xs(game)).toEqual([40, 80]);
  });

  it("with not, keep what touches nothing and leave the other object alone", async () => {
    const game = await play(
      [
        "event",
        "  when not Bird.touches(Seed, 5)",
        "  do Bird.destroy()",
        "  do Seed.destroy()",
      ].join("\n"),
    );
    // The bird at 40 touches no seed; every seed is destroyed.
    expect(xs(game)).toEqual([0]);
  });

  it("need an object first", () => {
    expect(issuesOf("event\n  when Bird.touches(1, 5)")).toEqual([
      "2:21 The value for other must be an object, such as Fennec",
    ]);
  });
});
