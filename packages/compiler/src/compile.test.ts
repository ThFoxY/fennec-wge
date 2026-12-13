import { stripTypeScriptTypes } from "node:module";
import { createProblem } from "@fennec-wge/format";
import {
  createGame,
  type EventProvider,
  type EventSystemFactory,
  type GameData,
  type ObjectType,
  Position,
} from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import type { EventSheetContext } from "./check-names.ts";
import { checkEventSheet, compileEventSheet, createEventsCheck } from "./compile.ts";

/** A dot that can move right, and tell how far right it is. */
const DOT: ObjectType<null> = {
  type: "test.dot",
  parse: () => ({ ok: true, properties: null }),
  create: () => {},
  conditions: {
    atLeastX: {
      description: "Is it at or right of x?",
      parameters: [{ name: "x", type: "number", description: "The x." }],
      test: (game, entity, [x]) => (game.world.get(entity, Position)?.x ?? 0) >= (x as number),
    },
    named: {
      description: "Has it this name?",
      parameters: [{ name: "name", type: "string", description: "The name.", choices: ["a", "b"] }],
      test: () => true,
    },
  },
  actions: {
    moveRight: {
      description: "Moves it right.",
      parameters: [{ name: "distance", type: "number", description: "The distance." }],
      run: (game, entity, [distance]) => {
        const position = game.world.get(entity, Position);
        if (position !== undefined) position.x += distance as number;
      },
    },
    show: {
      description: "Shows it or hides it.",
      parameters: [{ name: "visible", type: "boolean", description: "Shown or not." }],
      run: () => {},
    },
  },
};

const SILENT: ObjectType<null> = {
  type: "test.silent",
  parse: () => ({ ok: true, properties: null }),
  create: () => {},
};

/** Counts the ticks the event sheet wrote to. */
const log: string[] = [];

const CLOCK: EventProvider = {
  name: "Clock",
  description: "Game time.",
  conditions: {
    evenTick: {
      description: "Is the tick count even?",
      parameters: [],
      test: (game) => game.tick % 2 === 0,
    },
  },
  actions: {
    note: {
      description: "Writes to the test log.",
      parameters: [{ name: "text", type: "string", description: "The text." }],
      run: (game, [text]) => log.push(`${game.tick}:${text as string}`),
    },
  },
};

const CONTEXT: EventSheetContext = {
  objects: [
    { id: "dot000000001", name: "Dot", type: "test.dot" },
    { id: "dot000000002", name: "Big dot", type: "test.dot" },
    { id: "silent000001", name: "Silent", type: "test.silent" },
    { id: "ghost0000001", name: "Ghost", type: "test.ghost" },
    { id: "clock0000001", name: "Clock", type: "test.dot" },
  ],
  objectTypes: [DOT, SILENT],
  providers: [CLOCK],
};

/** The same, without the object that has a built-in's name. */
const RUN_CONTEXT: EventSheetContext = { ...CONTEXT, objects: CONTEXT.objects.slice(0, 3) };

const PATH = "scenes/main/main.events";

/** The issues of a sheet, as `line:column code message`. */
function issuesOf(text: string): string[] {
  return compileEventSheet(text, { ...CONTEXT, path: PATH }).issues.map(
    (issue) => `${issue.line}:${issue.column} ${issue.code} ${issue.message}`,
  );
}

describe("name and argument checks", () => {
  it.each([
    [
      "event\n  do Dott.moveRight(1)",
      [
        '2:6 event-reference There is no object or built-in named "Dott". Built-ins: Clock; objects are in objects/',
      ],
    ],
    [
      "event\n  do dot.moveRight(1)",
      ['2:6 event-reference There is no object or built-in named "dot". Did you mean Dot?'],
    ],
    [
      'event\n  do Clock.note("x")',
      ['2:6 event-reference "Clock" is both an object and a built-in: rename the object'],
    ],
    [
      "event\n  do Ghost.moveRight(1)",
      [
        '2:6 event-reference The object "Ghost" has the type test.ghost, which no plugin gives here, so its conditions, actions and values are unknown',
      ],
    ],
    [
      "event\n  do Dot.jump()",
      [
        '2:10 event-reference The object "Dot" (test.dot) has no action named "jump". Its actions: moveRight, show',
      ],
    ],
    [
      "event\n  when Dot.moveRight(1)",
      [
        '2:12 event-reference The object "Dot" (test.dot) has no condition named "moveRight": moveRight is an action, written after do',
      ],
    ],
    [
      "event\n  do Dot.atLeastX(1)",
      [
        '2:10 event-reference The object "Dot" (test.dot) has no action named "atLeastX": atLeastX is a condition, written after when',
      ],
    ],
    [
      "event\n  do Silent.moveRight(1)",
      [
        '2:13 event-reference The object "Silent" (test.silent) has no action named "moveRight". It has no actions',
      ],
    ],
    [
      "event\n  do Dot.toString()",
      [
        '2:10 event-reference The object "Dot" (test.dot) has no action named "toString". Its actions: moveRight, show',
      ],
    ],
    [
      "event\n  do Dot.moveRight()",
      ["2:19 invalid-value Dot.moveRight takes 1 value (distance), not 0"],
    ],
    [
      'event\n  do Dot.moveRight("far")',
      ["2:20 invalid-value The value for distance must be a number, not a string"],
    ],
    [
      "event\n  do Dot.show(1)",
      ["2:15 invalid-value The value for visible must be true or false, not a number"],
    ],
    [
      'event\n  when Dot.named("c")',
      ['2:18 invalid-value The value for name must be one of "a", "b"'],
    ],
    [
      "event aaaaaaaaaaaa\nevent aaaaaaaaaaaa",
      [
        "2:7 duplicate-id Another event already has the ID aaaaaaaaaaaa. Delete this ID, and fennec format gives the event a new one",
      ],
    ],
    ["disabled event\n  do Nobody.jump()\n  event\n    do Nobody.run()", []],
  ])("%j", (text, expected) => {
    expect(issuesOf(text)).toEqual(expected);
  });

  it("counts the values of a call that takes none", () => {
    const { issues } = compileEventSheet("event\n  when Clock.evenTick(1, 2)", {
      ...RUN_CONTEXT,
      path: PATH,
    });
    expect(issues.map((issue) => issue.message)).toEqual(["Clock.evenTick takes no value, not 2"]);
  });

  it("ignores choices on a parameter that is not a string", () => {
    const pick: ObjectType<null> = {
      ...DOT,
      actions: {
        go: {
          description: "Goes.",
          parameters: [
            { name: "speed", type: "number", description: "The speed.", choices: ["1"] },
          ],
          run: () => {},
        },
      },
    };
    const context = { ...RUN_CONTEXT, objectTypes: [pick, SILENT] };
    expect(compileEventSheet("event\n  do Dot.go(3)", { ...context, path: PATH }).issues).toEqual(
      [],
    );
  });

  it("refuses badly named or duplicated providers, as the runtime does", () => {
    const sheet = "event\n";
    expect(() =>
      compileEventSheet(sheet, {
        ...RUN_CONTEXT,
        providers: [{ ...CLOCK, name: "clock" }],
        path: PATH,
      }),
    ).toThrow('The event provider "clock" needs a PascalCase name');
    expect(() =>
      compileEventSheet(sheet, { ...RUN_CONTEXT, providers: [CLOCK, CLOCK], path: PATH }),
    ).toThrow("Two event providers are named Clock");
  });

  it("reports every mistake, sorted by line and column", () => {
    expect(
      issuesOf('event\n  do Dot.moveRight("a")\n  do Dot.show(1)\nevent\n  do Nobody.x()').map(
        (issue) => issue.slice(0, 4),
      ),
    ).toEqual(["2:20", "3:15", "5:6 "]);
  });

  it("stops at syntax mistakes before checking names", () => {
    expect(issuesOf("event\n  do Nobody.x(\n")).toEqual([
      '2:15 event-syntax Expected a value: a number such as 90, a string such as "run", true or false, a variable such as scene.score, or a value such as Fennec.x()',
    ]);
  });
});

const DATA: GameData = {
  manifest: {
    name: "Test",
    startSceneId: "scene0000001",
    settings: { width: 100, height: 100, textureFiltering: "pixel" },
  },
  objects: CONTEXT.objects.slice(0, 3).map((object) => ({ ...object, properties: {} })),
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
      instances: [0, 10, 20].map((x, index) => ({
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

/** Compiles a sheet, strips the types, and loads the module like a bundler would. */
async function load(text: string): Promise<EventSystemFactory> {
  const result = compileEventSheet(text, {
    ...CONTEXT,
    objects: CONTEXT.objects.slice(0, 3),
    path: PATH,
  });
  expect(result.issues).toEqual([]);
  const javascript = stripTypeScriptTypes(result.code as string);
  const module = (await import(
    /* @vite-ignore */ `data:text/javascript,${encodeURIComponent(javascript)}`
  )) as { createEventSystem: EventSystemFactory; EVENT_SHEET_PATH: string };
  expect(module.EVENT_SHEET_PATH).toBe(PATH);
  return module.createEventSystem;
}

/** Runs a compiled sheet for some ticks; returns the dots' x positions. */
async function run(text: string, ticks: number): Promise<number[]> {
  log.length = 0;
  const game = createGame({
    data: DATA,
    objectTypes: [DOT, SILENT],
    providers: [CLOCK],
    seed: 1,
    events: await load(text),
  });
  for (let tick = 0; tick < ticks; tick++) game.step();
  return game.world.query(Position).map((entity) => game.world.get(entity, Position)?.x ?? 0);
}

const WALK = `# Every dot moves; then only some of them.
event aaaaaaaaaaaa "All"
  do Dot.moveRight(1)

event bbbbbbbbbbbb "Far ones, on even ticks"
  when Clock.evenTick()
  when Dot.atLeastX(10)
  do Dot.moveRight(100)
  do Clock.note("far")
  event
    when not Dot.atLeastX(200)
    do Clock.note("sub")

disabled event "Never"
  do Dot.moveRight(1000)

event
  when not Clock.evenTick()
  do Clock.note("odd")
`;

describe("generated modules", () => {
  it("run top to bottom once per tick, with implicit picking", async () => {
    expect(await run(WALK, 3)).toEqual([3, 213, 223]);
    expect(log).toEqual(["0:far", "0:sub", "1:odd", "2:far"]);
  });

  it("read well: one block per event, with its line, and no runtime import", () => {
    const { code } = compileEventSheet(WALK, { ...RUN_CONTEXT, path: PATH });
    expect(code).toMatchInlineSnapshot(`
      "// Generated by the Fennec compiler from "scenes/main/main.events".
      // Do not edit: change the event sheet, and this module is generated again.
      import type { EventLibrary, System } from "@fennec-wge/runtime";

      /** The event sheet this module was compiled from. */
      export const EVENT_SHEET_PATH = "scenes/main/main.events";

      /** Creates the system that runs the event sheet once per tick, top to bottom. */
      export function createEventSystem(library: EventLibrary): System {
        const dotId = "dot000000001"; // "Dot"
        const dotMoveRight = library.instanceAction(dotId, "moveRight");
        const clockEvenTick = library.globalCondition("Clock", "evenTick");
        const dotAtLeastX = library.instanceCondition(dotId, "atLeastX");
        const clockNote = library.globalAction("Clock", "note");
        return {
          name: "fennec.events",
          run(game) {
            const tick = library.startTick(game);
            // Line 2: event aaaaaaaaaaaa "All"
            {
              const pick1 = tick.child();
              pick1.act(dotId, dotMoveRight, [1]);
            }
            // Line 5: event bbbbbbbbbbbb "Far ones, on even ticks"
            {
              const pick1 = tick.child();
              if (
                clockEvenTick.test(game, []) &&
                pick1.filter(dotId, dotAtLeastX, [10], false)
              ) {
                pick1.act(dotId, dotMoveRight, [100]);
                clockNote.run(game, ["far"]);
                // Line 10: event
                {
                  const pick2 = pick1.child();
                  if (pick2.filter(dotId, dotAtLeastX, [200], true)) {
                    clockNote.run(game, ["sub"]);
                  }
                }
              }
            }
            // Line 14: disabled event "Never": it does not run.
            // Line 17: event
            {
              const pick1 = tick.child();
              if (!clockEvenTick.test(game, [])) {
                clockNote.run(game, ["odd"]);
              }
            }
          },
        };
      }
      "
    `);
  });

  it("give unique, valid names to objects and members, and escape strings", async () => {
    const text = [
      "event",
      '  when "Big dot".atLeastX(0)',
      '  do "Big dot".moveRight(1)',
      "event",
      '  do Clock.note("line\u2028break")',
      "  do Dot.show(false)",
    ].join("\n");
    const { code } = compileEventSheet(text, { ...RUN_CONTEXT, path: PATH });
    expect(code).toContain('const bigDotId = "dot000000002"; // "Big dot"');
    expect(code).toContain('clockNote.run(game, ["line\\u2028break"]);');
    expect(await run(text, 1)).toEqual([0, 10, 20]);
    expect(log).toEqual(["0:line\u2028break"]);
  });

  it("escape the sheet's path in the header comment too", () => {
    const { code } = compileEventSheet("", { ...RUN_CONTEXT, path: "a\u2028b = evil()//" });
    expect(code?.split("\n")[0]).toBe(
      '// Generated by the Fennec compiler from "a\\u2028b = evil()//".',
    );
  });

  it("run an empty or fully disabled sheet", async () => {
    expect(await run("", 1)).toEqual([0, 10, 20]);
    expect(await run("disabled event\n  do Dot.moveRight(1)\n# end\n", 1)).toEqual([0, 10, 20]);
  });
});

describe("checkEventSheet and createEventsCheck", () => {
  it("give the canonical text with IDs, and the issues", () => {
    const ids = ["aaaaaaaaaaaa"];
    expect(
      checkEventSheet("event\n  do Dot.moveRight( 1 )", CONTEXT, () => ids.shift() as string),
    ).toEqual({
      issues: [],
      formatted: "event aaaaaaaaaaaa\n  do Dot.moveRight(1)\n",
    });
    expect(checkEventSheet("event\n  do Dot.jump()", CONTEXT).issues).toHaveLength(1);
    expect(checkEventSheet("evnt", CONTEXT)).toMatchObject({ formatted: undefined });
  });

  it("turn issues into problems of the sheet's file, with the project's objects", () => {
    const check = createEventsCheck(CONTEXT, () => "aaaaaaaaaaaa");
    const project = {
      manifest: { variables: { best: 0 } },
      objects: [{ id: "dot000000001", name: "Dot", type: "test.dot" }],
    };
    const scene = { definition: { variables: { score: 0 } } };
    const result = check(PATH, "event\n  do dot.moveRight(1)\n", project as never, scene as never);
    expect(result).toEqual({
      problems: [
        createProblem(
          "event-reference",
          { file: PATH, line: 2, column: 6 },
          'There is no object or built-in named "dot". Did you mean Dot?',
        ),
      ],
      formatted: "event aaaaaaaaaaaa\n  do dot.moveRight(1)\n",
    });
    expect(check(PATH, "evnt", project as never, scene as never)).not.toHaveProperty("formatted");
    const variables = check(
      PATH,
      "event\n  do scene.score += game.best\n  do game.best = scene.scor\n",
      project as never,
      scene as never,
    );
    expect(variables.problems.map((problem) => problem.message)).toEqual([
      'The scene has no variable named "scor". Its variables: score',
    ]);
  });
});
