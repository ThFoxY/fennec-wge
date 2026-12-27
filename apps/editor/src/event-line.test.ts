import { formatEventLine, parseEventSheet } from "@fennec-wge/compiler";
import { describe, expect, it } from "vitest";
import { canonicalLine, draftText, firstValue, readLine, toDraft } from "./event-line.ts";
import { choicesOf, membersOf, menuOf, valuesOf, variablesOf } from "./event-members.ts";
import { sheetContext } from "./event-sheets.ts";
import { toVisible } from "./event-tree.ts";
import { memoryStorage } from "./memory-storage.fixture.ts";
import { openProject } from "./open-project.ts";

const FUNCTIONS = `function addScore(points: number, why: string)
  do game.score += points

function half(n: number): number
  return n / 2
`;

async function sampleContext() {
  const { project } = await openProject(memoryStorage().storage);
  if (project === undefined) throw new Error("The sample opens");
  const { sheet } = parseEventSheet(FUNCTIONS);
  const [scene] = project.scenes;
  const objects = [
    ...project.objects,
    {
      ...(project.objects.find(({ name }) => name === "Player") ?? project.objects[0]),
      id: "h3r0h3r0h3r0",
      name: "Big hero",
      behaviors: [{ name: "Platform", type: "fennec.platform", properties: {} }],
    } as (typeof project.objects)[number],
  ];
  return sheetContext({ ...project, objects }, scene?.definition.id, sheet);
}

describe("the draft of a line", () => {
  it.each([
    "when Player.isNear(Coin, 12)",
    'or not Player.isNear("Big hero", Player.x() + 1)',
    'when Player.animationIs("run")',
    'when Player.animationIs("r" + "un")',
    'when Player.compareX(">=", 10)',
    'when "Big hero".Platform.isOnFloor()',
    'when Keyboard.keyHeldByPosition("Key\\"W")',
    "when Player.lives >= 1 + 2",
    "when not Player.hasKey",
    "when Player.x() < half(10)",
    'do Player.playAnimation("run")',
    "do Player.lives -= 1",
    'do "Big hero".lives = half(4)',
    'do addScore(10, "found it")',
    'do addScore(10, str(1) + ", 2")',
    'do "Big hero".Platform.simulateControl("left")',
    "return",
    "return 1 + 2",
  ])("gives back %s", async (text) => {
    const context = await sampleContext();
    const line = readLine(text);
    const draft = toDraft(line, context);
    expect(draft && canonicalLine(draftText(draft))).toBe(formatEventLine(line));
  });

  it.each([
    "when Nobody.isHere()",
    "when Player.isNear(Gone, 5)",
    "do Player.fly()",
    "do Player.nothing = 1",
    "do missing(1)",
    "do Player.moveBy(1)",
  ])("leaves %s to the text, as a disabled event may hold it", async (text) => {
    expect(toDraft(readLine(text), await sampleContext())).toBeUndefined();
  });

  it("does not tell a text from a calculation by its look", async () => {
    const draft = toDraft(readLine('do addScore(1, "1 + 1")'), await sampleContext());
    expect(draft?.statement).toMatchObject({
      values: [
        { isCalculated: true, text: "1" },
        { isCalculated: false, text: "1 + 1" },
      ],
    });
  });

  it("starts fields with values that suit them", async () => {
    const context = await sampleContext();
    const first = (owner: string, member: string, kind: "condition" | "action") =>
      membersOf(context, owner, kind)
        .find(({ name }) => name === member)
        ?.info.parameters.map((parameter) => firstValue(parameter, owner, context).text);
    expect(first("Player", "playAnimation", "action")).toEqual(["idle"]);
    expect(first("Player", "compareX", "condition")).toEqual(["=", "0"]);
    expect(first("Player", "setFlipped", "action")).toEqual(["true"]);
    expect(first("Coin", "collidesWith", "condition")).not.toEqual(["Coin"]);
  });

  it("says what is wrong with a text", () => {
    expect(() => readLine("when")).toThrow();
    expect(canonicalLine("when (")).toBeUndefined();
  });
});

describe("what menus offer", () => {
  it("cuts long menus, and keeps what is chosen", () => {
    const names = Array.from({ length: 3000 }, (_, index) => `v${index}`);
    expect(menuOf(names, "")).toHaveLength(1000);
    expect(menuOf(names, "v5")).toHaveLength(1000);
    expect(menuOf(names, "v2500")[0]).toBe("v2500");
    expect(menuOf(["a", "b"], "b")).toEqual(["a", "b"]);
    expect(menuOf(["a", "b"], "gone")).toEqual(["a", "b"]);
  });

  it("shows characters that would disguise a line", () => {
    expect(toVisible('do A.say("\u202ea\u2028")\n# b\u0007')).toBe(
      'do A.say("\\u202ea\\u2028")\n# b\\u0007',
    );
  });

  it("writes the variables of an object named as a word of events", async () => {
    const context = await sampleContext();
    const [first] = context.objects;
    if (first === undefined) throw new Error("The sample has objects");
    const objects = ["true", "scene"].map((name) => ({ ...first, name, variables: { hp: 1 } }));
    for (const line of ["do true.hp = 1", 'do "scene".hp = 1']) {
      expect(toDraft(readLine(line), { ...context, objects })).toBeDefined();
    }
  });

  it("lists the members of an object with those of its behaviors, and of built-ins", async () => {
    const context = await sampleContext();
    const names = (owner: string) => membersOf(context, owner, "condition").map(({ name }) => name);
    expect(names("Big hero")).toEqual(
      expect.arrayContaining(["isNear", "animationIs", "Platform.isOnFloor"]),
    );
    expect(names("Keyboard")).toContain("keyHeldByPosition");
    expect(names("Nobody")).toEqual([]);
  });

  it("lists the names a parameter accepts", () => {
    const parameter = { name: "name", type: "string", description: "" } as const;
    const owner = { id: "a", name: "A", type: "t", properties: { animations: { run: {} } } };
    expect(choicesOf({ ...parameter, keysOf: "animations" }, owner)).toEqual(["run"]);
    expect(choicesOf({ ...parameter, keysOf: "sounds" }, owner)).toBeUndefined();
    expect(choicesOf({ ...parameter, choices: ["a"] }, owner)).toEqual(["a"]);
  });

  it("lists variables and values as events write them", async () => {
    const context = await sampleContext();
    expect(variablesOf(context).get('"Big hero".lives')).toBe("number");
    const groups = valuesOf(context, ["points"]);
    const values = groups.flatMap((group) => group.values);
    expect(values).toEqual(
      expect.arrayContaining([
        "points",
        "Player.x()",
        '"Big hero".Platform.speedX()',
        "half()",
        "str()",
      ]),
    );
    expect(values).not.toContain("addScore()");
  });
});
