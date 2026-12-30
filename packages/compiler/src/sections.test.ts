import type { EventProvider } from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import { checkEventSheet, compileEventSheet } from "./compile.ts";
import { formatEventSheet } from "./format-sheet.ts";
import { parseEventSheet } from "./parse.ts";

const CONSOLE: EventProvider = {
  name: "Console",
  description: "The test log.",
  actions: {
    print: {
      description: "Writes to the test log.",
      parameters: [{ name: "text", type: "string", description: "The text." }],
      run: () => {},
    },
  },
};
const CONTEXT = { objects: [], objectTypes: [], providers: [CONSOLE] };

const SHEET = `section aaaaaaaaaaaa "Gems" icon gem colors #6b5430 #f4f2ea
  # About the first event
  event bbbbbbbbbbbb "Collect"
    do Console.print("a")

  section cccccccccccc "Inside"
    event dddddddddddd
      do Console.print("b")
    # Last in the inner section
  # Last in the outer section

disabled section eeeeeeeeeeee "Later"
  event ffffffffffff
    do Console.print("c")
`;

const issuesOf = (text: string) =>
  parseEventSheet(text).issues.map(({ line, column, message }) => `${line}:${column} ${message}`);

describe("sections", () => {
  it("reads what is indented under them, and writes it back the same", () => {
    const { sheet, issues } = parseEventSheet(SHEET);
    expect(issues).toEqual([]);
    expect(sheet.items).toMatchObject([
      {
        kind: "section",
        id: "aaaaaaaaaaaa",
        name: "Gems",
        disabled: false,
        icon: { name: "gem", at: { line: 1, column: 34 } },
        colors: { background: "#6b5430", text: "#f4f2ea" },
        body: [
          { kind: "comment" },
          { kind: "event" },
          { kind: "section", body: [{ kind: "event" }, { text: "Last in the inner section" }] },
          { text: "Last in the outer section" },
        ],
      },
      { kind: "section", disabled: true, icon: undefined, colors: undefined },
    ]);
    expect(formatEventSheet(sheet)).toBe(SHEET);
  });

  it("keeps the order of the last comments, whatever their indentation", () => {
    const text = `section "A"
  section "B"
    event
  # one
    # two
# three
  # four
event
`;
    const { sheet } = parseEventSheet(text);
    const written = formatEventSheet(sheet);
    expect(written.match(/one|two|three|four/g)).toEqual(["one", "two", "three", "four"]);
    expect(formatEventSheet(parseEventSheet(written).sheet)).toBe(written);
    expect(sheet.items.map(({ kind }) => kind)).toEqual(["section", "comment", "comment", "event"]);
  });

  it("writes colors in lower case, and gives sections an ID", () => {
    let count = 0;
    const { formatted, issues } = checkEventSheet(
      'section   "A"  colors  #ABCDEF   #000000\n  event\n',
      CONTEXT,
      () => `${count++}`.padStart(12, "0"),
    );
    expect(issues).toEqual([]);
    expect(formatted).toBe(
      'section 000000000000 "A" colors #abcdef #000000\n  event 000000000001\n',
    );
  });

  it.each([
    ["section", '1:8 Give the section a name, in quotes: "Gems"'],
    ['section " "', "1:9 Give the section a name"],
    [
      'section nope "A"',
      '1:9 A section ID is 12 characters from 0-9 and a-z, such as k3x9w2a7p1qd. Put the name in quotes: "Gems"',
    ],
    ['section "A" icon', "1:17 Write the name of an icon after icon, such as gem"],
    [
      'section "A" colors #6b5430',
      "1:27 Write two colors after colors, for the background and the text, such as #6b5430 #f4f2ea",
    ],
    [
      'section "A" colors #000000 #ffffff icon gem',
      "1:36 Only icon, then colors, may come after the section's name on its line",
    ],
    [
      'event\n  section "A"',
      "2:3 A section is at the top level or in another section, never in an event or a function",
    ],
    [
      'section "A"\n  function f()',
      "2:1 A function is declared at the top level, not inside an event or a section",
    ],
    [
      'section "A"\n  do Console.print("a")',
      "2:1 An action belongs to an event: indent it by two spaces under its event line",
    ],
    [
      'section "A"\n    event',
      "2:3 A sub-event is indented too far: 4 spaces, where at most 2 fit here",
    ],
  ])("reports %j", (text, issue) => {
    expect(issuesOf(text)).toEqual([issue]);
  });

  it("runs the events in the order of the sheet, but not those of a disabled section", () => {
    const { code, issues } = compileEventSheet(SHEET, { ...CONTEXT, path: "a.events" });
    expect(issues).toEqual([]);
    expect(code?.match(/Print\.run\(game, \["(.)"\]\)|section .*/g)).toEqual([
      'section aaaaaaaaaaaa "Gems"',
      expect.stringContaining('["a"]'),
      'section cccccccccccc "Inside"',
      expect.stringContaining('["b"]'),
      'section eeeeeeeeeeee "Later": it does not run.',
    ]);
  });

  it("checks the names in a section unless it is disabled, and IDs in both", () => {
    const wrong = "  event aaaaaaaaaaaa\n    do Nothing.here()\n";
    const check = (text: string) => checkEventSheet(text, CONTEXT).issues.map(({ code }) => code);
    expect(check(`section "A"\n${wrong}`)).toEqual(["event-reference"]);
    expect(check(`disabled section "A"\n${wrong}`)).toEqual([]);
    expect(check(`disabled section aaaaaaaaaaaa "A"\n${wrong}`)).toEqual(["duplicate-id"]);
    expect(
      checkEventSheet('section "A"\n', CONTEXT, undefined, { isShared: true }).issues[0]?.message,
    ).toBe("functions.events holds functions only: move this section to a scene's event sheet");
  });

  it("warns about an icon Fennec does not have, and still compiles", () => {
    const text = 'section "A" icon no-such-icon\n';
    expect(checkEventSheet(text, CONTEXT).issues).toMatchObject([
      { code: "unknown-icon", line: 1, column: 18 },
    ]);
    expect(compileEventSheet(text, { ...CONTEXT, path: "a.events" }).issues).toEqual([]);
  });
});
