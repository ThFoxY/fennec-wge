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
import { checkEventSheet, compileEventSheet, type SharedFunctions } from "./compile.ts";
import { formatEventSheet } from "./format-sheet.ts";
import { parseEventSheet } from "./parse.ts";

/** A dot: a position, a condition on it, a value, and two actions. */
const DOT: ObjectType<null> = {
  type: "test.dot",
  parse: () => ({ ok: true, properties: null }),
  create: () => {},
  conditions: {
    atLeast: {
      description: "Is it at or right of x?",
      parameters: [{ name: "x", type: "number", description: "The x." }],
      test: (game, entity, [x]) => (game.world.get(entity, Position)?.x ?? 0) >= (x as number),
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
  },
};

const log: string[] = [];

const CONSOLE: EventProvider = {
  name: "Console",
  description: "The test log.",
  conditions: {
    yes: { description: "Always true.", parameters: [], test: () => true },
    no: { description: "Always false.", parameters: [], test: () => false },
  },
  actions: {
    print: {
      description: "Writes to the test log.",
      parameters: [{ name: "text", type: "string", description: "The text." }],
      run: (_, [text]) => log.push(text as string),
    },
  },
};

const OBJECTS = [
  { id: "dot000000001", name: "Dot", type: "test.dot", variables: { rank: 0 } },
  { id: "star00000001", name: "Star", type: "test.dot" },
];
const GAME_VARIABLES = { total: 0 };
const SCENE_VARIABLES = { count: 0 };
const CONTEXT: EventSheetContext = {
  objects: OBJECTS,
  objectTypes: [DOT],
  providers: [CONSOLE],
  gameVariables: GAME_VARIABLES,
  sceneVariables: SCENE_VARIABLES,
};
const PATH = "scenes/main/main.events";

const DATA: GameData = {
  manifest: {
    name: "Test",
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
      instances: [0, 10, 20, 30].map((x, index) => ({
        id: `instance000${index}`,
        objectId: "dot000000001",
        layerId: "layer0000001",
        x,
        y: 0,
      })),
    },
  ],
  images: [],
};

const shared = (text: string): SharedFunctions => ({ path: "functions.events", text });

function issuesOf(text: string, functions?: string): string[] {
  return compileEventSheet(text, {
    ...CONTEXT,
    path: PATH,
    ...(functions === undefined ? {} : { functions: shared(functions) }),
  }).issues.map(
    (issue) =>
      `${issue.path ?? ""}${issue.path ? ":" : ""}${issue.line}:${issue.column} ${issue.message}`,
  );
}

async function play(text: string, functions?: string): Promise<Game> {
  const options = {
    ...CONTEXT,
    path: PATH,
    ...(functions === undefined ? {} : { functions: shared(functions) }),
  };
  const result = compileEventSheet(text, options);
  expect(result.issues).toEqual([]);
  const javascript = stripTypeScriptTypes(result.code as string);
  // JavaScript is the same module without its types.
  const { code } = compileEventSheet(text, { ...options, language: "javascript" });
  expect(code?.replace(/\s/g, "")).toBe(javascript.replace(/\s/g, ""));
  const module = (await import(
    /* @vite-ignore */ `data:text/javascript,${encodeURIComponent(javascript)}`
  )) as { createEventSystem: EventSystemFactory };
  log.length = 0;
  const game = createGame({
    data: DATA,
    objectTypes: [DOT],
    providers: [CONSOLE],
    seed: 1,
    events: module.createEventSystem,
  });
  game.step();
  return game;
}

const xs = (game: Game): number[] =>
  game.world.query(Position).map((entity) => game.world.get(entity, Position)?.x ?? 0);

describe("parsing and formatting or, for each and functions", () => {
  it("writes them in one canonical way, and reads them back the same", () => {
    const text = [
      "function addPoints( points:number , label:string ):number",
      "  for each Dot",
      "  when Dot.atLeast(points)",
      "  or not  Console.yes()",
      "  do Console.print(label)",
      "  return   points*2",
      "",
      'event "Main"',
      '  for each  "Dot"',
      '  do  addPoints(1, "a")',
      "  disabled event",
      '    do Console.print( "b")',
      "",
    ].join("\n");
    const formatted = formatEventSheet(parseEventSheet(text).sheet);
    expect(formatted).toBe(
      [
        "function addPoints(points: number, label: string): number",
        "  for each Dot",
        "  when Dot.atLeast(points)",
        "  or not Console.yes()",
        "  do Console.print(label)",
        "  return points * 2",
        "",
        'event "Main"',
        "  for each Dot",
        '  do addPoints(1, "a")',
        "  disabled event",
        '    do Console.print("b")',
        "",
      ].join("\n"),
    );
    expect(formatEventSheet(parseEventSheet(formatted).sheet)).toBe(formatted);
  });

  it.each([
    [
      "event\n  or Console.yes()",
      "2:3 An or line comes right after a when line, or another or line",
    ],
    [
      'event\n  do Console.print("a")\n  or Console.yes()',
      "3:3 Put the conditions of an event before its actions and sub-events",
    ],
    [
      "event\n  when Console.yes()\n  for each Dot",
      "3:3 Put for each first in its event, before its conditions",
    ],
    ["event\n  for Dot", "2:7 Write for each, then an object's name"],
    ["event\n  for each 3", '2:12 Expected an object\'s name, such as Gem or "Big coin"'],
    ["event\n  return 1", "2:3 return belongs to a function"],
    [
      "event\n  function f()",
      "2:1 A function is declared at the top level, not inside an event or a section",
    ],
    [
      "function F()",
      "1:10 A function has a camelCase name: letters and digits, starting with a lower-case letter",
    ],
    ["function f(a)", "1:13 Expected : and a type: number, string or boolean"],
    ["function f(a: numbers)", "1:15 Expected a type: number, string or boolean"],
    [
      "function f(a: number b: number)",
      "1:22 Expected a comma between parameters, or ) after the last one",
    ],
    [
      "function f() x",
      "1:14 Nothing comes after a function's parameters but : and the type it returns",
    ],
    ["function f", "1:11 Expected ( after f, then its parameters"],
  ])("reports %j", (text, expected) => {
    const { issues } = parseEventSheet(text);
    expect(issues.map((issue) => `${issue.line}:${issue.column} ${issue.message}`)).toEqual([
      expected,
    ]);
  });
});

describe("checking functions", () => {
  it.each([
    [
      "event\n  do nope()",
      '2:6 There is no function named "nope". Built-in functions: str, floor, round, abs, min, max, random',
    ],
    ["function f(a: number)\nevent\n  do f()", "3:6 f takes 1 value (a), not 0"],
    [
      'function f(a: number)\nevent\n  do f("x")',
      "3:8 The value for a must be a number, not a string",
    ],
    ["function f()\nevent\n  when f() = 1", "3:8 f returns nothing: call it as an action, do f(…)"],
    [
      "event\n  do str(1)",
      "2:6 str() gives a value and does nothing on its own: use it in an expression",
    ],
    ['function f(): number\n  return "a"', "2:10 f returns a number, not a string"],
    ["function f(): number\n  return", "2:3 f returns a number: write return and a value"],
    [
      "function f()\n  return 1",
      "2:10 f returns nothing: write return alone, or give its type, as in function f(…): number",
    ],
    [
      "function floor()",
      "1:10 floor is a reserved word or a built-in function: name the function otherwise",
    ],
    ["function f()\nfunction f()", "2:10 Another function is already named f"],
    ["function f(a: number, a: number)", "1:23 f has two parameters named a"],
    ["function f(scene: number)", "1:12 scene is a reserved word: name the parameter otherwise"],
    [
      "function f(Dot: number)",
      "1:12 A parameter has a camelCase name, then its type: points: number",
    ],
    [
      "event\n  for each Ghost",
      '2:12 There is no object or built-in named "Ghost". Built-ins: Console; objects are in objects/',
    ],
  ])("reports %j", (text, expected) => {
    expect(issuesOf(text)).toEqual([expected]);
  });

  it("checks shared functions once, with their path, and without scene variables", () => {
    expect(issuesOf("event\n  do helper()", "function helper()\n  do scene.count += 1")).toEqual([
      "functions.events:2:6 A function of functions.events cannot read scene variables, which differ from scene to scene: give the value as a parameter",
    ]);
    expect(issuesOf("function helper()", "function helper()")).toEqual([
      "1:10 functions.events already has a function named helper: name this one otherwise",
    ]);
    expect(issuesOf("event", "function (")).toEqual([
      "functions.events:1:10 A function has a camelCase name: letters and digits, starting with a lower-case letter",
    ]);
    const check = checkEventSheet("event\n  do Console.yes()\n", CONTEXT, undefined, {
      isShared: true,
    });
    expect(check.issues.map((issue) => issue.message)).toEqual([
      "functions.events holds functions only: move this event to a scene's event sheet",
    ]);
  });

  it("still knows the shared functions read without mistakes, and their event IDs", () => {
    const functions = shared(
      "function broken(\n\nfunction helper()\n  event aaaaaaaaaaaa\n    when Console.yes()\n",
    );
    const check = (text: string): string[] =>
      checkEventSheet(text, CONTEXT, undefined, { functions }).issues.map(
        (issue) => `${issue.path ?? ""} ${issue.message}`,
      );
    // The broken line is reported when functions.events itself is checked, not here.
    expect(check("event aaaaaaaaaaaa\n  do helper()\n")).toEqual([]);
  });
});

describe("running or, for each and functions", () => {
  it("adds up the instances the branches of an or picked", async () => {
    const game = await play(
      [
        "event",
        "  when Dot.atLeast(30)",
        "  or not Dot.atLeast(10)",
        "  or Console.no()",
        "  do Dot.moveTo(99)",
      ].join("\n"),
    );
    expect(xs(game)).toEqual([99, 10, 20, 99]);
  });

  it("runs an event once per instance, alone, in creation order", async () => {
    const game = await play(
      [
        "event",
        "  for each Dot",
        "  when Dot.x() >= 10",
        "  do scene.count += 1",
        "  do Dot.rank = scene.count",
        "  do Console.print(str(Dot.x()))",
      ].join("\n"),
    );
    expect(log).toEqual(["10", "20", "30"]);
    const ranks = game.world.query(Position).map((entity) => game.world.get(entity, Variables));
    expect(ranks).toEqual([{ rank: 0 }, { rank: 1 }, { rank: 2 }, { rank: 3 }]);
  });

  it("calls functions with the caller's picking, returns values, and allows recursion", async () => {
    const functions = [
      "function addTotal(points: number)",
      "  do game.total += points",
      "",
      "function factorial(n: number): number",
      "  event",
      "    when n <= 1",
      "    return 1",
      "  event",
      "    return n * factorial(n - 1)",
    ].join("\n");
    const game = await play(
      [
        "function moveRight()",
        "  do Dot.moveTo(Dot.x() + 1)",
        "",
        "function half(value: number): number",
        "  return value / 2",
        "",
        "event",
        "  when Dot.atLeast(20)",
        "  do moveRight()",
        "  do addTotal(factorial(5))",
        "",
        "event",
        "  when Dot.x() < half(Dot.x() + 20)",
        "  do Dot.moveTo(Dot.x() + 100)",
      ].join("\n"),
      functions,
    );
    // Dots at 20 and 30 moved right; then those left of half(x + 20) moved 100.
    expect(xs(game)).toEqual([100, 110, 21, 31]);
    expect(game.world.get(2 + 4, Variables)).toEqual({ total: 120 });
  });

  it("loops over a parent's picking, and calls functions for each instance of an action", async () => {
    const game = await play(
      [
        "function f(fArg: number): number",
        "  return fArg + 1",
        "",
        "event",
        "  when Dot.atLeast(20)",
        "  event",
        "    for each Dot",
        "    do scene.count += 1",
        "    do Dot.rank = scene.count",
        "",
        "event",
        "  do Dot.moveTo(f(Dot.x()))",
      ].join("\n"),
    );
    const ranks = game.world.query(Position).map((entity) => game.world.get(entity, Variables));
    expect(ranks).toEqual([{ rank: 0 }, { rank: 0 }, { rank: 1 }, { rank: 2 }]);
    expect(xs(game)).toEqual([1, 11, 21, 31]);
  });

  it("stops the game past 64 nested calls", async () => {
    await expect(
      play("function forever()\n  do forever()\n\nevent\n  do forever()"),
    ).rejects.toThrow("Event functions are nested more than 64 calls deep, at forever");
  });
});

describe("xor lines", () => {
  it("holds for the game when exactly one test holds", async () => {
    log.length = 0;
    const event = (...tests: string[]) =>
      `event\n  when Console.${tests.join("\n  xor Console.")}\n  do Console.print("${tests.join(" ")}")\n`;
    await play(
      [
        event("yes()", "no()"),
        event("no()", "yes()"),
        event("yes()", "yes()"),
        event("no()", "no()"),
        // Not "an odd number of tests".
        event("yes()", "yes()", "yes()"),
        event("no()", "no()", "yes()"),
      ].join("\n"),
    );
    expect(log).toEqual(["yes() no()", "no() yes()", "no() no() yes()"]);
  });

  it("picks the instances of an object that exactly one test is true for", async () => {
    const game = await play(`event
  when Dot.atLeast(10)
  xor Dot.x() >= 20
  xor not Dot.atLeast(5)
  do Dot.moveTo(99)
`);
    expect(game.world.query(Position).map((dot) => game.world.get(dot, Position)?.x)).toEqual([
      99, 99, 20, 30,
    ]);
  });

  it("writes them back, and refuses groups that mix or and xor, or what they are about", () => {
    const text = "event\n  when Dot.atLeast(1)\n  xor not Dot.atLeast(2)\n";
    expect(formatEventSheet(parseEventSheet(text).sheet)).toBe(text);
    const mixed = "event\n  when Console.yes()\n  or Console.no()\n  xor Console.no()\n";
    expect(issuesOf(mixed)).toEqual([
      "4:3 One group has or lines, or xor lines, not both: start another group with when",
    ]);
    expect(issuesOf("event\n  xor Console.no()\n")).toEqual([
      "2:3 An xor line comes right after a when line, or another xor line",
    ]);
    expect(
      issuesOf("event\n  when Dot.atLeast(1)\n  xor Console.no()\n  xor Star.atLeast(1)\n"),
    ).toEqual([
      "3:7 The conditions joined by xor are all about the game, or all about one object, not about Dot and the game: use two events",
      "4:7 The conditions joined by xor are all about the game, or all about one object, not about Dot and Star: use two events",
    ]);
  });
});
