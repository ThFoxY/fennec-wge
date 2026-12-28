import { EVENT_PLUGINS } from "@fennec-wge/cli/project-rules";
import { formatObjectName, parseEventSheet } from "@fennec-wge/compiler";
import { describe, expect, it } from "vitest";
import {
  canonicalLine,
  draftText,
  firstStatement,
  readLine,
  toDraft,
  type ValueField,
  valueIn,
  withFirstValues,
  withValue,
} from "./event-line.ts";
import { membersOf, type SheetContext } from "./event-members.ts";
import { phraseOf, phraseText } from "./event-phrases.ts";

const TYPES = EVENT_PLUGINS.objectTypes.map(({ type }) => type);
const BEHAVIORS = (EVENT_PLUGINS.behaviorTypes ?? []).map(({ type }) => type);
const FUNCTIONS = parseEventSheet(
  "function heal(points: number, why: string)\n  return\nfunction half(n: number): number\n  return n / 2\n",
).sheet.items.filter((item) => item.kind === "functionDeclaration");

const context: SheetContext = {
  ...EVENT_PLUGINS,
  objects: [
    {
      id: "h3r0h3r0h3r0",
      name: "Hero",
      type: "fennec.active",
      variables: { lives: 3, name: "Fen", hasKey: false },
      properties: { animations: { idle: {}, run: {} } },
      behaviors: BEHAVIORS.map((type, index) => ({
        name: `Behavior${index}`,
        type,
        properties: {},
      })),
    },
    ...TYPES.map((type, index) => ({ id: `b1gb1gb1gb1${index}`, name: `Big ${index}`, type })),
  ],
  gameVariables: { score: 0 },
  sceneVariables: { gems: 0 },
  functions: FUNCTIONS,
};
const read = (text: string) => phraseText(phraseOf(readLine(text), context));

describe("phraseOf", () => {
  it.each([
    ['when Hero.isNear("Big 1", 12)', "Hero is within 12 px of Big 1"],
    ['when Hero.collidesWith("Big 1")', "Hero touches Big 1"],
    ['when Hero.compareX("==", 1 + 2)', "Hero position X is equal to 1 + 2"],
    ['when Keyboard.keyHeldByPosition("KeyW")', "Key KeyW is held"],
    ["when Scene.justStarted()", "The scene just started"],
    ["when Hero.x() < 10", "Hero position X is less than 10"],
    ["when Hero.hasKey", "Hero variable hasKey is true"],
    ["when not game.score >= 10", "Game variable score is at least 10"],
    ["when half(4) = 2", "half(4) is equal to 2"],
    ['do Hero.playAnimation("run")', "Hero plays run"],
    ["do Hero.setFlipped(true)", "Hero is flipped: yes"],
    ["do Hero.setPosition(1, 2 + 3)", "Hero goes to 1, 2 + 3"],
    ["do Hero.hasKey = false", "Hero variable hasKey becomes no"],
    ["do scene.gems += 1", "Scene variable gems grows by 1"],
    ['do Hero.name = "Ali"', "Hero variable name becomes Ali"],
    ['do heal(5, "a gem")', "Call heal with 5 a gem"],
    ["return", "End the function"],
    ["return 1 + 2", "Give back 1 + 2"],
    // An object of a disabled event that is gone.
    ["do Ghost.destroy()", "Ghost.destroy()"],
    ["when not Ghost.isMoving()", "Ghost.isMoving()"],
  ])("reads %s", (text, sentence) => {
    expect(read(text)).toBe(sentence);
  });

  it("has a sentence, with every value, for each condition and action of Fennec", () => {
    const missing: string[] = [];
    const owners = [...context.objects.map(({ name }) => name), "Keyboard", "Scene"];
    for (const owner of owners) {
      for (const [kind, keyword] of [
        ["condition", "when"],
        ["action", "do"],
      ] as const) {
        for (const { name, info } of membersOf(context, owner, kind)) {
          const statement = withFirstValues(
            { kind: "member", owner, member: name, values: [] },
            keyword,
            context,
          );
          const phrase = phraseOf(
            readLine(draftText({ keyword, isNegated: false, statement })),
            context,
          );
          const shown = phrase.parts.filter(({ kind: part }) => part !== "text").length;
          const comparison = info.parameters.some(({ name: own }) => own === "operator") ? 1 : 0;
          const subject = context.objects.some((object) => object.name === owner) ? 1 : 0;
          if (phrase.icon === "puzzle" || phrase.icon === "code") missing.push(`${owner}.${name}`);
          expect(shown).toBe(info.parameters.length - comparison + subject);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("names a member of another plugin as it is", () => {
    const phrase = phraseOf(readLine("do Sound.play(1)"), {
      ...context,
      providers: [
        {
          name: "Sound",
          actions: {
            play: {
              description: "",
              parameters: [{ name: "volume", type: "number", description: "" }],
            },
          },
        } as unknown as SheetContext["providers"][number],
      ],
    });
    expect(phraseText(phrase)).toBe("Sound.play 1");
  });

  it("shows characters that reorder a text", () => {
    expect(read('do Hero.name = "a\u202eb"')).toBe("Hero variable name becomes a\\u202eb");
  });
});

describe("the value changed in its place", () => {
  const change = (text: string, field: ValueField, next: string) => {
    const draft = toDraft(readLine(text), context);
    return draft && canonicalLine(draftText(withValue(draft, field, next)));
  };
  it.each<[string, ValueField, string, string]>([
    ['when not Hero.isNear("Big 1", 12)', 1, "20", 'when not Hero.isNear("Big 1", 20)'],
    ["when Hero.lives > 1", "right", "2 * 3", "when Hero.lives > 2 * 3"],
    ["when half(4) > 1", "left", "half(6)", "when half(6) > 1"],
    ['do Hero.name = "Ali"', "value", 'O"k', 'do Hero.name = "O\\"k"'],
    ['do heal(5, "a gem")', 1, "a coin", 'do heal(5, "a coin")'],
    ["return 1", "value", "2", "return 2"],
  ])("changes %s", (text, field, next, expected) => {
    expect(change(text, field, next)).toBe(expected);
  });

  it("keeps a mistake out", () => {
    expect(change("when Hero.lives > 1", "right", "2 >")).toBeUndefined();
  });

  it("gives what a field takes", () => {
    const parameter = (text: string, field: ValueField) => {
      const draft = toDraft(readLine(text), context);
      return draft && valueIn(draft, field, context)?.parameter.type;
    };
    expect(parameter('do Hero.playAnimation("run")', 0)).toBe("string");
    expect(parameter("do Hero.hasKey = true", "value")).toBe("boolean");
    expect(parameter("when Hero.lives > 1", "right")).toBe("number");
    expect(parameter("return 1", "value")).toBe("number");
    expect(parameter("when Hero.lives > 1", 0)).toBeUndefined();
    expect(parameter("when Hero.lives > 1", "value")).toBeUndefined();
  });
});

describe("firstStatement", () => {
  it.each([
    ["#comparison", "when scene.gems = 0"],
    ["#assignment", "do scene.gems = 1"],
    ["#function", 'do heal(0, "")'],
    ["#return", "return"],
  ])("starts %s", (subject, expected) => {
    const statement = firstStatement(subject, context);
    const keyword = subject === "#comparison" ? "when" : "do";
    expect(canonicalLine(draftText({ keyword, isNegated: false, statement }))).toBe(expected);
  });

  it("leaves the member of an object to choose", () => {
    const [{ name } = { name: "" }] = context.objects;
    expect(firstStatement(name, context)).toMatchObject({ owner: formatObjectName(name) });
  });
});
