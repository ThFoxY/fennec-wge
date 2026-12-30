import { describe, expect, it } from "vitest";
import { addEventIds, formatEventSheet } from "./format-sheet.ts";
import { parseEventSheet } from "./parse.ts";
import type { ActionNode, EventNode } from "./syntax-tree.ts";

/** Formats a text that has no syntax mistake. */
function format(text: string): string {
  const { sheet, issues } = parseEventSheet(text);
  expect(issues).toEqual([]);
  return formatEventSheet(sheet);
}

const MESSY = [
  "",
  "#Walking   ",
  'event   k3x9w2a7p1qd   "Walk right"',
  "",
  "",
  '  when   not Keyboard.keyHeldByPosition( "ArrowRight" ,true,1.50 )',
  "  do Fennec.moveAtSpeed(90,-0)",
  "    #",
  "  event",
  '    do "Big coin".moveBy(1e3, 0.000001)',
  "    do Épée.moveBy(1, 2)",
  'disabled    event "Later"',
  "",
].join("\r\n");

const CANONICAL = `# Walking
event k3x9w2a7p1qd "Walk right"

  when not Keyboard.keyHeldByPosition("ArrowRight", true, 1.5)
  do Fennec.moveAtSpeed(90, 0)
  #
  event
    do "Big coin".moveBy(1000, 0.000001)
    do Épée.moveBy(1, 2)
disabled event "Later"
`;

describe("formatEventSheet", () => {
  it("writes the canonical form: spacing, numbers, strings, quotes and blank lines", () => {
    expect(format(MESSY)).toBe(CANONICAL);
  });

  it("changes nothing in canonical text", () => {
    expect(format(CANONICAL)).toBe(CANONICAL);
  });

  it("writes an empty sheet as an empty text", () => {
    expect(format("\n\n")).toBe("");
    expect(format("#")).toBe("#\n");
  });

  it("escapes names and strings, so they read back the same", () => {
    const text = 'event "Say \\"hi\\"\\n"\n  do A.say("tab\\there")\n';
    expect(format(text)).toBe(text);
    const event = parseEventSheet(format(text)).sheet.items[0] as EventNode;
    expect(event.name).toBe('Say "hi"\n');
  });
});

describe("formatEventSheet and comments", () => {
  it("moves a comment to the line it comes before, whatever its indentation", () => {
    expect(format('event "A"\n  do X.y()\n  # about y\nevent "B"\n  # last\n')).toBe(
      'event "A"\n  do X.y()\n# about y\nevent "B"\n# last\n',
    );
  });

  it("refuses a tree that would write text meaning something else", () => {
    const { sheet } = parseEventSheet('event aaaaaaaaaaaa "A"\n  do X.y()\n');
    const event = sheet.items[0] as EventNode;
    const action = event.body[0] as ActionNode;
    const comment = {
      kind: "comment",
      text: "x\ndo X.y()",
      line: 1,
      blankLineBefore: false,
    } as const;
    expect(() => formatEventSheet({ items: [comment] })).toThrow(
      "A comment cannot hold a line break",
    );
    expect(() => formatEventSheet({ items: [{ ...event, id: "bad" }] })).toThrow(
      'The ID of an event is 12 characters from 0-9 and a-z, not "bad"',
    );
    const renamed = { ...action, statement: { ...action.statement, member: "y()\ndo X.z" } };
    expect(() => formatEventSheet({ items: [{ ...event, body: [renamed] }] })).toThrow(
      "A condition, an action or a value has a camelCase name",
    );
    const variable = {
      ...action,
      statement: {
        kind: "assignment",
        target: {
          kind: "scopeVariable",
          scope: "scene",
          name: "_x",
          at: event.idAt,
          nameAt: event.idAt,
        },
        operator: "=",
        value: { kind: "literal", value: 1, at: event.idAt },
        operatorAt: event.idAt,
      },
    } as unknown as ActionNode;
    expect(() => formatEventSheet({ items: [{ ...event, body: [variable] }] })).toThrow(
      `A variable's name starts with a letter, not "_x"`,
    );
  });
});

describe("addEventIds", () => {
  it("gives an ID to every event that has none, never one already used", () => {
    const ids = ["k3x9w2a7p1qd", "aaaaaaaaaaaa", "bbbbbbbbbbbb", "cccccccccccc"];
    const { sheet } = parseEventSheet('event k3x9w2a7p1qd\nevent "A"\n  event\ndisabled event\n');
    const filled = addEventIds(sheet, () => ids.shift() as string);
    expect(formatEventSheet(filled)).toBe(
      'event k3x9w2a7p1qd\nevent aaaaaaaaaaaa "A"\n  event bbbbbbbbbbbb\ndisabled event cccccccccccc\n',
    );
  });

  it("uses random IDs by default, and keeps the tree it was given", () => {
    const { sheet } = parseEventSheet("event\n");
    const filled = addEventIds(sheet);
    expect((filled.items[0] as EventNode).id).toMatch(/^[0-9a-z]{12}$/);
    expect((sheet.items[0] as EventNode).id).toBeUndefined();
  });
});
