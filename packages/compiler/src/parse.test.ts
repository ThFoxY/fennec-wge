import { describe, expect, it } from "vitest";
import { formatEventLine } from "./format-sheet.ts";
import { parseEventLine, parseEventSheet } from "./parse.ts";
import type { ConditionNode, EventNode } from "./syntax-tree.ts";

const SHEET = `# Walking
event k3x9w2a7p1qd "Walk right"
  when Keyboard.keyHeldByPosition("ArrowRight")
  when not Fennec.isFlipped()
  do Fennec.moveAtSpeed(90, -0.5)

  # Only the fennecs that are running
  event
    when "Big coin".compareX(">=", 1e3)
    do Fennec.setFlipped(true)

disabled event "Later"
  do Fennec.playAnimation("say \\"hi\\"")
`;

/** The issues of a text, as `line:column message`. */
function issuesOf(text: string): string[] {
  return parseEventSheet(text).issues.map(
    (issue) => `${issue.line}:${issue.column} ${issue.message}`,
  );
}

describe("parseEventSheet", () => {
  it("reads events, conditions, actions, sub-events, comments and blank lines", () => {
    const { sheet, issues } = parseEventSheet(SHEET);
    expect(issues).toEqual([]);
    expect(sheet.items.map((item) => item.kind)).toEqual(["comment", "event", "event"]);
    const walk = sheet.items[1] as EventNode;
    expect(walk).toMatchObject({
      id: "k3x9w2a7p1qd",
      idAt: { line: 2, column: 7 },
      name: "Walk right",
      disabled: false,
      line: 2,
      blankLineBefore: false,
    });
    expect(walk.body.map((item) => item.kind)).toEqual([
      "condition",
      "condition",
      "action",
      "comment",
      "event",
    ]);
    expect(walk.body[0]).toMatchObject({
      negated: false,
      test: {
        kind: "call",
        owner: "Keyboard",
        quoted: false,
        at: { line: 3, column: 8 },
        member: "keyHeldByPosition",
        memberAt: { line: 3, column: 17 },
        arguments: [{ kind: "literal", value: "ArrowRight", at: { line: 3, column: 35 } }],
        openAt: { line: 3, column: 34 },
      },
    });
    expect((walk.body[1] as ConditionNode).negated).toBe(true);
    expect(walk.body[2]).toMatchObject({
      statement: { arguments: [{ value: 90 }, { value: -0.5 }] },
    });
    expect(walk.body[3]).toMatchObject({
      text: "Only the fennecs that are running",
      blankLineBefore: true,
    });
    const sub = walk.body[4] as EventNode;
    expect(sub).toMatchObject({ id: undefined, name: undefined, line: 8 });
    expect(sub.body[0]).toMatchObject({
      test: { owner: "Big coin", quoted: true, arguments: [{ value: ">=" }, { value: 1000 }] },
    });
    expect(sub.body[1]).toMatchObject({ statement: { arguments: [{ value: true }] } });
    const later = sheet.items[2] as EventNode;
    expect(later).toMatchObject({ disabled: true, name: "Later", blankLineBefore: true });
    expect(later.body[0]).toMatchObject({ statement: { arguments: [{ value: 'say "hi"' }] } });
  });

  it("reads CRLF line endings, an empty sheet, and spaces between tokens", () => {
    expect(parseEventSheet("event\r\n  do A.b( 1 ,2 )\r\n").issues).toEqual([]);
    expect(parseEventSheet("").sheet.items).toEqual([]);
    expect(parseEventSheet("\n\n").sheet.items).toEqual([]);
  });

  it("gives comments to the next line's event, and keeps trailing ones at the end", () => {
    const { sheet } = parseEventSheet(
      "event\n  do A.b()\n# about the next action\n  do A.c()\n#end",
    );
    const event = sheet.items[0] as EventNode;
    expect(event.body.map((item) => item.kind)).toEqual(["action", "comment", "action"]);
    expect(sheet.items[1]).toMatchObject({ kind: "comment", text: "end" });
  });

  it("closes sub-events when a line is indented less", () => {
    const { sheet, issues } = parseEventSheet("event\n  event\n    do A.b()\n  event\nevent\n");
    expect(issues).toEqual([]);
    expect(sheet.items).toHaveLength(2);
    expect((sheet.items[0] as EventNode).body).toHaveLength(2);
  });

  it("reads `not` after a tab, and refuses a member name that is not camelCase", () => {
    const { sheet } = parseEventSheet("event\n  when not\tA.b()\n");
    expect((sheet.items[0] as EventNode).body[0]).toMatchObject({ negated: true });
    const message =
      "A condition, an action or a value has a camelCase name: letters and digits, starting with a lower-case letter";
    expect(issuesOf("event\n  do A.Jump()")).toEqual([`2:8 ${message}`]);
    expect(issuesOf("event\n  do A.x\u00b2()")).toEqual([`2:8 ${message}`]);
  });

  it("reads `not` as the name of an object when a dot follows it", () => {
    const { sheet } = parseEventSheet("event\n  when not.ready()\n");
    expect((sheet.items[0] as EventNode).body[0]).toMatchObject({
      negated: false,
      test: { owner: "not" },
    });
  });

  it.each([
    ["event\n\tdo A.b()", ["2:1 Indent with spaces, not tabs: two per level"]],
    ["event\n do A.b()", ["2:1 Indent with two spaces per level: this line has 1"]],
    [
      "evnt",
      [
        "1:1 A line starts with event, section, function, when, or, xor, for, do, return or #. Check the spelling of the first word",
      ],
    ],
    [
      "do A.b()",
      ["1:1 An action belongs to an event: indent it by two spaces under its event line"],
    ],
    [
      "when A.b()",
      ["1:1 A condition belongs to an event: indent it by two spaces under its event line"],
    ],
    [
      "event\n    do A.b()",
      ["2:3 An action is indented too far: 4 spaces, where at most 2 fit here"],
    ],
    ["  event", ["1:1 A sub-event is indented too far: 2 spaces, where at most 0 fit here"]],
    [
      "event\n  do A.b()\n  when A.c()",
      ["3:3 Put the conditions of an event before its actions and sub-events"],
    ],
    ["event\n  event\n  do A.b()", ["3:3 Put the actions of an event before its sub-events"]],
    ["disabled walk", ["1:10 Write disabled event or disabled section, then its ID and name"]],
    ['event"Walk"', ["1:6 Put a space after event"]],
    [
      "event abc",
      [
        '1:7 An event ID is 12 characters from 0-9 and a-z, such as k3x9w2a7p1qd. Put the name in quotes: "Walk right"',
      ],
    ],
    ["event k3x9w2a7p1qd Walk", ['1:20 Put the event\'s name in quotes: "Walk right"']],
    ['event "Walk" "Run"', ["1:14 Nothing comes after the event's name on its line"]],
    ["event\n  when", ["2:7 Put a space after when"]],
    [
      "event\n  whenA.b()",
      [
        "2:3 A line starts with event, section, function, when, or, xor, for, do, return or #. Check the spelling of the first word",
      ],
    ],
    ["event\n  do(A.b()", ["2:5 Put a space after do"]],
    ["event\n  when\tA.b(1)", []],
    [
      "event\n  do 3.b()",
      [
        "2:6 An action is a call, such as Fennec.moveBy(2, 0) or addScore(10), or a change of a variable, such as scene.score += 1",
      ],
    ],
    ["event\n  do A b()", ["2:7 Expected a dot after A, then an action or a variable: A.name()"]],
    [
      "event\n  do A.()",
      ["2:8 Expected a name after the dot: a condition, an action, a value or a variable"],
    ],
    ["event\n  do A.b", ["2:9 Expected =, += or -= to change b, or ( to call an action: b()"]],
    ["event\n  do A.b(1 2)", ["2:12 Expected a comma between values, or ) after the last one"]],
    [
      "event\n  do A.b(?)",
      [
        '2:10 Expected a value: a number such as 90, a string such as "run", true or false, a variable such as scene.score, or a value such as Fennec.x()',
      ],
    ],
    ["event\n  do A.b(1e999)", ["2:10 This number is too large"]],
    [
      "event\n  do A.b() # move",
      ["2:12 Nothing comes after the closing ). A comment goes on its own line, starting with #"],
    ],
    ['event\n  do A.b("run)', ["2:10 This string has no closing quote"]],
    [
      'event\n  do A.b("\\q")',
      [
        '2:10 This string is not valid: write \\" for a quote, \\\\ for a backslash and \\n for a new line',
      ],
    ],
  ])("reports %j", (text, expected) => {
    expect(issuesOf(text)).toEqual(expected);
  });

  it("reports every mistake in one pass, and keeps the valid lines", () => {
    const { sheet, issues } = parseEventSheet("event\n  do A.b(\n  do A.c()\nevnt\nevent\n");
    expect(issues.map((issue) => issue.line)).toEqual([2, 4]);
    expect(sheet.items).toHaveLength(2);
    expect((sheet.items[0] as EventNode).body).toHaveLength(1);
    expect(issues.every((issue) => issue.code === "event-syntax")).toBe(true);
  });
});

describe("a hostile sheet", () => {
  it.each(["\r", "\u2028", "\u2029"])("refuses a comment with the line break %j", (end) => {
    const { issues } = parseEventSheet(`event\n  # a${end}b\n`);
    expect(issues).toMatchObject([{ line: 2, column: 3, code: "event-syntax" }]);
  });

  it("reads any number of comments", () => {
    expect(parseEventSheet("# a\n".repeat(200_000)).sheet.items).toHaveLength(200_000);
  });
});

describe("parseEventLine", () => {
  it.each([
    ["  when   not Gem.isNear(Fennec,12) ", "when not Gem.isNear(Fennec, 12)"],
    ["or scene.score>=10", "or scene.score >= 10"],
    ['do "Big coin".destroy()', 'do "Big coin".destroy()'],
    ["do scene.score+=1", "do scene.score += 1"],
    ["return points*2", "return points * 2"],
  ])("reads %s on its own", (text, canonical) => {
    const read = parseEventLine(text);
    expect("line" in read && formatEventLine(read.line)).toBe(canonical);
  });

  it.each([
    ["when Gem.isNear(", /./],
    ["when true\n  do Gem.destroy()", /^Write one line/],
    ["# a comment", /^Write one line/],
    ["event", /^Write one line/],
    ["", /^Write one line/],
    ["for each Gem", /./],
    ["Gem.destroy()", /A line starts with/],
    ["constructor Gem.destroy()", /A line starts with/],
    ["do Floor(1)", /camelCase name, such as str or addScore, not Floor/],
    ["when été() > 1", /camelCase name/],
  ])("refuses %j, and says why", (text, message) => {
    const read = parseEventLine(text);
    expect("error" in read && read.error).toMatch(message);
  });
});
