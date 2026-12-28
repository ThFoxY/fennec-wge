import { stripTypeScriptTypes } from "node:module";
import {
  createGame,
  type EventProvider,
  type EventSystemFactory,
  type Game,
  type GameData,
  type ObjectType,
  Position,
  Variables,
} from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import type { EventSheetContext } from "./check-names.ts";
import { compileEventSheet } from "./compile.ts";
import { formatEventSheet } from "./format-sheet.ts";
import { parseEventSheet } from "./parse.ts";

/** A coin: a position, a value, a condition with an object parameter, and destroy. */
const COIN: ObjectType<null> = {
  type: "test.coin",
  parse: () => ({ ok: true, properties: null }),
  create: () => {},
  conditions: {
    isNear: {
      description: "Is an instance of the other object at most this far?",
      parameters: [
        { name: "other", type: "object", description: "The other object." },
        { name: "distance", type: "number", description: "The distance." },
      ],
      test: (game, entity, [others, distance]) => {
        const here = game.world.get(entity, Position);
        return (others as readonly number[]).some((other) => {
          const there = game.world.get(other, Position);
          return (
            here !== undefined &&
            there !== undefined &&
            other !== entity &&
            Math.abs(here.x - there.x) <= (distance as number)
          );
        });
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
    moveTo: {
      description: "Moves it.",
      parameters: [{ name: "x", type: "number", description: "The x." }],
      run: (game, entity, [x]) => {
        const position = game.world.get(entity, Position);
        if (position !== undefined) position.x = x as number;
      },
    },
  },
  values: {
    x: {
      description: "Its x.",
      parameters: [],
      returns: "number",
      get: (game, entity) => game.world.get(entity, Position)?.x ?? 0,
    },
    isLeft: {
      description: "Is it left of 50?",
      parameters: [],
      returns: "boolean",
      get: (game, entity) => (game.world.get(entity, Position)?.x ?? 0) < 50,
    },
  },
};

const log: string[] = [];

const CONSOLE: EventProvider = {
  name: "Console",
  description: "The test log.",
  actions: {
    print: {
      description: "Writes to the test log.",
      parameters: [{ name: "text", type: "string", description: "The text." }],
      run: (_, [text]) => log.push(text as string),
    },
  },
  values: {
    answer: { description: "42.", parameters: [], returns: "number", get: () => 42 },
  },
};

const OBJECTS = [
  { id: "coin00000001", name: "Coin", type: "test.coin", variables: { value: 10, label: "c" } },
  { id: "player000001", name: "Player", type: "test.coin", variables: { lives: 3 } },
  { id: "gameobject01", name: "game", type: "test.coin" },
];

const GAME_VARIABLES = { best: 0, title: "Run" };
const SCENE_VARIABLES = { score: 0, done: false, text: "" };

const CONTEXT: EventSheetContext = {
  objects: OBJECTS,
  objectTypes: [COIN],
  providers: [CONSOLE],
  gameVariables: GAME_VARIABLES,
  sceneVariables: SCENE_VARIABLES,
};

const PATH = "scenes/main/main.events";

const DATA: GameData = {
  manifest: {
    name: "Test",
    startSceneId: "scene0000001",
    settings: { width: 100, height: 100, textureFiltering: "pixel" },
    variables: GAME_VARIABLES,
  },
  objects: OBJECTS.map((object) => ({ ...object, properties: {} })),
  scenes: [
    {
      definition: {
        id: "scene0000001",
        name: "Main",
        width: 100,
        height: 100,
        backgroundColor: "#000000",
        layers: [{ id: "layer0000001", name: "Main" }],
        variables: SCENE_VARIABLES,
      },
      instances: [
        { id: "instance0001", objectId: "player000001", layerId: "layer0000001", x: 0, y: 0 },
        { id: "instance0002", objectId: "coin00000001", layerId: "layer0000001", x: 5, y: 0 },
        { id: "instance0003", objectId: "coin00000001", layerId: "layer0000001", x: 60, y: 0 },
        { id: "instance0004", objectId: "coin00000001", layerId: "layer0000001", x: 90, y: 0 },
      ],
    },
  ],
  images: [],
};

function issuesOf(text: string): string[] {
  return compileEventSheet(text, { ...CONTEXT, path: PATH }).issues.map(
    (issue) => `${issue.line}:${issue.column} ${issue.message}`,
  );
}

async function load(text: string): Promise<EventSystemFactory> {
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
  return module.createEventSystem;
}

async function play(text: string, ticks = 1, seed = 1): Promise<Game> {
  log.length = 0;
  const game = createGame({
    data: DATA,
    objectTypes: [COIN],
    providers: [CONSOLE],
    seed,
    events: await load(text),
  });
  for (let tick = 0; tick < ticks; tick++) game.step();
  return game;
}

const scene = (game: Game) => game.world.get(1, Variables);

describe("parsing and formatting expressions", () => {
  it("writes every expression in one canonical way, and reads it back the same", () => {
    const text = [
      "event",
      "  when scene.score>=10*(2+game.best)",
      '  when not "game".x( )<-1',
      "  when Coin.isNear( Player ,12 )",
      "  when Coin.isLeft()",
      "  do scene.score+=-Coin.value%3",
      '  do scene.text="a"+str( floor(1.5) )',
      "  do Coin.label = Coin.label",
      "  do Player.lives-=min(1, max(0,random(2)))",
      '  do Console.print("x" + str(- Console.answer()))',
      "",
    ].join("\n");
    const formatted = formatEventSheet(parseEventSheet(text).sheet);
    expect(formatted).toBe(
      [
        "event",
        "  when scene.score >= 10 * (2 + game.best)",
        '  when not "game".x() < -1',
        "  when Coin.isNear(Player, 12)",
        "  when Coin.isLeft()",
        "  do scene.score += -Coin.value % 3",
        '  do scene.text = "a" + str(floor(1.5))',
        "  do Coin.label = Coin.label",
        "  do Player.lives -= min(1, max(0, random(2)))",
        '  do Console.print("x" + str(-Console.answer()))',
        "",
      ].join("\n"),
    );
    expect(formatEventSheet(parseEventSheet(formatted).sheet)).toBe(formatted);
    expect(issuesOf(text)).toEqual([]);
  });

  it("reads operators by precedence, from the left", () => {
    const { sheet } = parseEventSheet("event\n  when 1 - 2 - 3 * 4 = 0\n");
    const event = sheet.items[0] as unknown as { body: { test: unknown }[] };
    expect(event.body[0]?.test).toMatchObject({
      kind: "comparison",
      operator: "=",
      left: {
        kind: "binary",
        operator: "-",
        left: { kind: "binary", operator: "-", left: { value: 1 }, right: { value: 2 } },
        right: { kind: "binary", operator: "*" },
      },
    });
  });

  it.each([
    ["event\n  when (1 + 2", "2:14 Expected ) to close the ( at column 8"],
    [
      "event\n  when scene.score() = 1",
      "2:19 scene holds variables only: write scene.score, with no ( )",
    ],
    [
      "event\n  do 5 = 3",
      "2:6 Only a variable can be changed with =, += or -=, such as scene.score += 1",
    ],
    ["event\n  when scene._x = 1", "2:14 A variable's name starts with a letter"],
    [
      "event\n  when scene.score = 1 2",
      "2:24 Expected an operator such as + or -, or the end of the line. A comment goes on its own line, starting with #",
    ],
    [
      "event\n  do scene.score += ",
      '2:21 Expected a value: a number such as 90, a string such as "run", true or false, a variable such as scene.score, or a value such as Fennec.x()',
    ],
  ])("reports a syntax mistake in %j", (text, issue) => {
    expect(issuesOf(text)).toEqual([issue]);
  });
});

describe("checking expressions", () => {
  it.each([
    [
      "  when scene.scor = 1",
      '2:14 The scene has no variable named "scor". Its variables: score, done, text',
    ],
    [
      "  when game.lives = 1",
      '2:13 The game has no variable named "lives". Its variables: best, title',
    ],
    [
      "  when Coin.isNear = 1",
      '2:13 The object "Coin" has no variable named "isNear": isNear is a condition, written isNear()',
    ],
    [
      "  when Coin.lives = 1",
      '2:13 The object "Coin" has no variable named "lives". Its variables: value, label',
    ],
    ["  when Console.x = 1", "2:8 Console is a built-in, not an object: it has no variables"],
    [
      "  when Coin.x() = scene.text",
      "2:17 = compares two values of one type, not a number and a string",
    ],
    ['  when scene.text < "b"', "2:19 < compares two numbers, not a string and a string"],
    [
      "  when scene.score",
      "2:8 A condition is true or false, not a number: compare it, such as scene.score >= 10",
    ],
    [
      "  when Coin.value = Player.lives",
      "2:8 A comparison reads one object at most, not Coin and Player: compare with a scene variable, or use a condition such as isNear",
    ],
    [
      '  do scene.text = "a" + 1',
      "2:23 + adds two numbers or joins two strings, not a string and a number. str() turns a value into a string",
    ],
    ['  do scene.score = 2 * "a"', "2:22 * works on two numbers, not a number and a string"],
    ['  do scene.score = -"a"', "2:20 - works on a number, not on a string"],
    [
      "  do scene.score = sqrt(4)",
      '2:20 There is no function named "sqrt". Built-in functions: str, floor, round, abs, min, max, random',
    ],
    ["  do scene.score = min(4)", "2:20 min takes 2 values, not 1"],
    ['  do scene.score = floor("4")', "2:26 floor takes a number, not a string"],
    ['  do scene.score = "4"', "2:18 score holds a number: it cannot take a string"],
    [
      "  do scene.done += true",
      "2:17 += adds a number to a number, or a string to a string, not a boolean to a boolean",
    ],
    ['  do scene.text -= "a"', "2:17 -= takes a number from a number, not a string from a string"],
    [
      "  do scene.score = Coin",
      "2:20 Coin alone is an object: write Coin.name for one of its variables, or Coin.name() for a value",
    ],
    ["  when Coin.isNear(3, 1)", "2:20 The value for other must be an object, such as Fennec"],
    [
      "  when Coin.isNear(Nobody, 1)",
      '2:20 There is no object or built-in named "Nobody". Built-ins: Console; objects are in objects/',
    ],
    [
      "  when Coin.isNear(Player, scene.text)",
      "2:28 The value for distance must be a number, not a string",
    ],
    [
      "  do scene.score = Coin.destroy()",
      '2:25 The object "Coin" (test.coin) has no value named "destroy": destroy is an action, written after do',
    ],
    [
      "  when Console.answer()",
      "2:8 A condition is true or false, not a number: compare it, such as scene.score >= 10",
    ],
    [
      "  do Nobody.lives = 1",
      '2:6 There is no object or built-in named "Nobody". Built-ins: Console; objects are in objects/',
    ],
  ])("reports %j", (line, issue) => {
    expect(issuesOf(`event\n${line}`)).toEqual([issue]);
  });

  it("accepts a boolean value or variable as a condition, and an object name in quotes", () => {
    expect(
      issuesOf(
        'event\n  when scene.done\n  when not Coin.isLeft()\n  when Coin.isNear("Player", 1)',
      ),
    ).toEqual([]);
  });
});

describe("running expressions", () => {
  it("changes scene, game and object variables, and computes values", async () => {
    const game = await play(
      [
        "event",
        "  do scene.score += 10 * 2 + Console.answer()",
        '  do scene.text = "Score: " + str(scene.score)',
        "  do game.best = max(game.best, scene.score)",
        '  do game.title += "!"',
        "  do Coin.value -= 1",
        "  do Coin.label = Coin.label + str(Coin.x())",
        "  do scene.done = true",
      ].join("\n"),
      2,
    );
    expect(scene(game)).toEqual({ score: 124, done: true, text: "Score: 124" });
    expect(game.world.get(6, Variables)).toEqual({ best: 124, title: "Run!!" });
    expect(game.world.get(3, Variables)).toEqual({ value: 8, label: "c55" });
    expect(game.world.get(5, Variables)).toEqual({ value: 8, label: "c9090" });
  });

  it("divides by zero to 0, and rounds and draws whole numbers", async () => {
    const game = await play(
      [
        "event",
        "  do scene.score = 7 / 0 + 7 % 0 + 7 % 4 + round(2.5) + floor(-0.5) + abs(-2)",
        "  do game.best = random(6) + random(0) * 100 + random(-3) * 100",
      ].join("\n"),
    );
    expect(scene(game)?.["score"]).toBe(0 + 0 + 3 + 3 - 1 + 2);
    const best = game.world.get(6, Variables)?.["best"] as number;
    expect(Number.isInteger(best) && best >= 0 && best < 6).toBe(true);
    const again = await play(
      "event\n  do game.best = random(6) + random(0) * 100 + random(-3) * 100",
    );
    expect(again.world.get(6, Variables)?.["best"]).toBe(best);
  });

  it("picks with comparisons and conditions, and reads other objects' first instance", async () => {
    const game = await play(
      [
        "event",
        "  when Coin.x() > 50",
        "  when not Coin.x() = 90",
        "  do Coin.value = 0",
        "  do Coin.moveTo(Player.x() + Coin.x())",
        "event",
        "  when Coin.isNear(Player, 10)",
        "  when Coin.isLeft()",
        '  do Coin.label = "near"',
        "  do scene.score = Coin.value + Player.lives",
        "event",
        "  when Coin.value = 99",
        '  do scene.text = "never"',
      ].join("\n"),
    );
    expect(game.world.get(3, Variables)).toEqual({ value: 10, label: "near" });
    expect(game.world.get(4, Variables)).toEqual({ value: 0, label: "c" });
    expect(game.world.get(4, Position)).toEqual({ x: 60, y: 0 });
    expect(game.world.get(5, Variables)).toEqual({ value: 10, label: "c" });
    expect(scene(game)).toEqual({ score: 13, done: false, text: "" });
  });

  it("tests the game once when a comparison reads no object", async () => {
    const game = await play(
      "event\n  when scene.score < 2\n  do scene.score += 1\n  do Console.print(str(scene.score))",
      3,
    );
    expect(scene(game)?.["score"]).toBe(2);
    expect(log).toEqual(["1", "2"]);
  });

  it("leaves destroyed instances out, and reads defaults when none is picked", async () => {
    const game = await play(
      [
        "event",
        "  when Coin.isNear(Player, 10)",
        "  do Coin.destroy()",
        "  do scene.score = Coin.value + 1",
        '  do scene.text = Coin.label + "|"',
        "event",
        "  do scene.score += Coin.x()",
      ].join("\n"),
    );
    expect(game.world.isAlive(3)).toBe(false);
    expect(scene(game)).toEqual({ score: 61, done: false, text: "|" });
  });

  it("generates readable code", () => {
    const result = compileEventSheet(
      [
        "event aaaaaaaaaaaa",
        "  when Coin.value >= 2",
        "  when Coin.isNear(Player, scene.score / 2)",
        "  do Coin.value -= 1",
        "  do game.best = random(3)",
      ].join("\n"),
      { ...CONTEXT, path: PATH },
    );
    expect(result.code).toMatchInlineSnapshot(`
      "// Generated by the Fennec compiler from "scenes/main/main.events".
      // Do not edit: change the event sheet, and this module is generated again.
      import type { EventLibrary, Game, System } from "@fennec-wge/runtime";

      /** The event sheet this module was compiled from. */
      export const EVENT_SHEET_PATH = "scenes/main/main.events";

      /** Division by zero gives 0 (docs/adr/0057). */
      function divide(a: number, b: number): number {
        return b === 0 ? 0 : a / b;
      }

      /** A whole number from 0 to n - 1, from the game's seeded generator; else 0. */
      function randomBelow(game: Game, n: number): number {
        const count = Math.min(Math.floor(n), 4294967296);
        return count >= 1 ? game.random.nextInt(0, count - 1) : 0;
      }

      /** Creates the system that runs the event sheet once per tick, top to bottom. */
      export function createEventSystem(library: EventLibrary): System {
        const coinId = "coin00000001"; // "Coin"
        const coinIsNear = library.instanceCondition(coinId, "isNear");
        const playerId = "player000001"; // "Player"
        return {
          name: "fennec.events",
          run(game) {
            const tick = library.startTick(game);
            const gameVariables = library.gameVariables(game);
            const sceneVariables = library.sceneVariables(game);
            // Line 1: event aaaaaaaaaaaa
            {
              const pick1 = tick.child();
              if (
                pick1.filterWith(coinId, (entity) => (library.variables(game, entity).value as number) >= 2) &&
                pick1.filterWith(coinId, (entity) => coinIsNear.test(game, entity, [pick1.instances(playerId), divide((sceneVariables.score as number), 2)]))
              ) {
                pick1.each(coinId, (entity) => {
                  const variables = library.variables(game, entity);
                  variables.value = (variables.value as number) - 1;
                });
                gameVariables.best = randomBelow(game, 3);
              }
            }
          },
        };
      }
      "
    `);
  });
});
