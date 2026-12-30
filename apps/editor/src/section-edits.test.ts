import { formatEventSheet, parseEventSheet } from "@fennec-wge/compiler";
import { describe, expect, it } from "vitest";
import { contrastOf, joinComment, splitComment } from "./event-colors.ts";
import { duplicateBlock, type Edited, moveItem, setJoin } from "./event-edits.ts";
import { type BlockRow, rowsOf, titleOf, withoutFolded } from "./event-rows.ts";
import {
  addEvent,
  addSection,
  addSectionComment,
  changeSection,
  countEvents,
  moveTo,
  moveToSection,
  removeSection,
  sectionsOf,
  turnSection,
} from "./section-edits.ts";

const SHEET = `event "A"

# About the gems.
section "Gems" icon gem colors #6b5430 #f4f2ea
  event "B"
    do A.a()

    event "C"

  section "Inside"
    # Of D.
    event "D"

section "Empty"

event "E"
`;
const [A, GEMS, B, INSIDE, D, EMPTY, E] = [[0], [2], [2, 0], [2, 1], [2, 1, 1], [3], [4]];

const read = (text: string) => parseEventSheet(text).sheet;
const text = ({ sheet }: Edited) => formatEventSheet(sheet);
/** The names in a sheet, each with its level, and what an edit points at. */
const outline = (edited: Edited) => {
  const written = text(edited);
  expect(formatEventSheet(read(written))).toBe(written);
  return [...written.matchAll(/^( *)(?:disabled )?(?:event|section)(?: "(\w+)")?/gm)]
    .map(([, space = "", name = "-"]) => (space.length / 2 || "") + name)
    .join(" ");
};
const named = { name: " New ", icon: undefined, colors: undefined };

describe("sections", () => {
  it("are found with their events, and give their colors to the events inside", () => {
    const sheet = read(SHEET);
    const sections = sectionsOf(sheet);
    expect(sections.map(({ section, path }) => [section.name, path])).toEqual([
      ["Gems", GEMS],
      ["Inside", INSIDE],
      ["Empty", EMPTY],
    ]);
    expect(sections.map(({ section }) => countEvents(section))).toEqual([3, 1, 0]);
    const blocks = rowsOf(sheet).filter((row): row is BlockRow => row.kind === "block");
    expect(
      blocks.map((row) => [
        titleOf(row),
        row.section?.name,
        row.colors?.background,
        row.canMove,
        row.depth,
      ]),
    ).toEqual([
      ["Event 1: A", undefined, undefined, true, 0],
      ["Event 2: B", "Gems", "#6b5430", true, 1],
      ["Event 3: C", "Gems", "#6b5430", false, 2],
      ["Event 4: D", "Inside", "#6b5430", true, 2],
      ["Event 5: E", undefined, undefined, true, 0],
    ]);
  });

  it("hide what they hold when folded, and nothing after", () => {
    const rows = rowsOf(read(SHEET));
    const shown = (...folded: string[]) =>
      withoutFolded(rows, (key) => folded.includes(key)).map(({ path }) => path.join("."));
    expect(shown("2")).toEqual(["0", "1", "2", "3", "4"]);
    expect(shown("2.1", "3")).toEqual(["0", "1", "2", "2.0", "2.0.1", "2.1", "3", "4"]);
  });

  it("take new events and sections, or have them after", () => {
    const sheet = read(SHEET);
    expect(outline(addEvent(sheet))).toBe("A Gems 1B 2C 1Inside 2D Empty E -");
    expect(outline(addEvent(sheet, GEMS))).toBe("A Gems 1B 2C 1Inside 2D 1- Empty E");
    expect(outline(addEvent(sheet, [2, 0, 1]))).toBe("A Gems 1B 2C 1- 1Inside 2D Empty E");
    expect(addEvent(sheet, EMPTY).path).toEqual([3, 0]);
    expect(outline(addSection(sheet, named, { after: B }))).toBe(
      "A Gems 1B 2C 1New 1Inside 2D Empty E",
    );
    const inside = addSection(sheet, named, { inside: INSIDE });
    expect(outline(inside)).toBe("A Gems 1B 2C 1Inside 2D 2New Empty E");
    expect(inside.path).toEqual([2, 1, 2]);
  });

  it("change, turn off and on, and keep what they hold", () => {
    const sheet = read(SHEET);
    const colors = { background: "#000000", text: "#ffffff" };
    const changed = changeSection(sheet, GEMS, { name: "Coins", icon: "coins", colors });
    expect(text(changed)).toBe(
      SHEET.replace(/section "Gems".*/, 'section "Coins" icon coins colors #000000 #ffffff'),
    );
    const off = turnSection(sheet, INSIDE, true);
    expect(text(off)).toBe(SHEET.replace('section "Inside"', 'disabled section "Inside"'));
    expect(text(turnSection(off.sheet, INSIDE, false))).toBe(SHEET);
  });

  it("go without their events, which still do not run if they did not", () => {
    const sheet = read(SHEET);
    const kept = removeSection(sheet, GEMS);
    expect(outline(kept)).toBe("A B 1C Inside 1D Empty E");
    expect(text(kept)).toContain('# About the gems.\nevent "B"');
    const off = removeSection(turnSection(sheet, GEMS, true).sheet, GEMS);
    expect(text(off)).toContain('disabled event "B"');
    expect(text(off)).toContain('disabled section "Inside"');
    expect(removeSection(read('section "Only"\n'), [0]).path).toBeUndefined();
  });

  it("get a comment of their own, apart from their events", () => {
    const edited = addSectionComment(read(SHEET), GEMS, "One\nTwo");
    expect(text(edited)).toContain('#f4f2ea\n  # One\n  # Two\n\n  event "B"');
    expect(edited.path).toEqual([2, 0]);
    expect(text(addSectionComment(read(SHEET), GEMS, " "))).toBe(SHEET);
    // It stays in a section with nothing else.
    expect(text(addSectionComment(read(SHEET), EMPTY, "Later"))).toContain(
      'section "Empty"\n  # Later\n\nevent "E"',
    );
  });

  it("move and copy with all they hold", () => {
    const sheet = read(SHEET);
    expect(outline(moveItem(sheet, GEMS, -1))).toBe("Gems 1B 2C 1Inside 2D A Empty E");
    expect(outline(duplicateBlock(sheet, INSIDE))).toBe(
      "A Gems 1B 2C 1Inside 2D 1Inside 2D Empty E",
    );
  });
});

describe("moving to another place", () => {
  it.each([
    ["an event to a section", A, GEMS, "Gems 1B 2C 1Inside 2D 1A Empty E"],
    ["an event to a section above", E, INSIDE, "A Gems 1B 2C 1Inside 2D 2E Empty"],
    ["an event out, before another", D, A, "D A Gems 1B 2C 1Inside Empty E"],
    ["an event before one inside another", E, [2, 0, 1], "A Gems 1E 1B 2C 1Inside 2D Empty"],
    ["an event down in its section", B, INSIDE, "A Gems 1Inside 2D 2B 3C Empty E"],
    ["a section to another", GEMS, EMPTY, "A Empty 1Gems 2B 3C 2Inside 3D E"],
    ["nothing to itself", GEMS, GEMS, "A Gems 1B 2C 1Inside 2D Empty E"],
    ["nothing inside itself", GEMS, INSIDE, "A Gems 1B 2C 1Inside 2D Empty E"],
    ["no event out of another", [2, 0, 1], EMPTY, "A Gems 1B 2C 1Inside 2D Empty E"],
  ])("moves %s", (_, from, to, expected) => {
    expect(outline(moveTo(read(SHEET), from, to))).toBe(expected);
  });

  it("takes the comments along, and says where it is", () => {
    const edited = moveTo(read(SHEET), D, E);
    expect(text(edited)).toContain('section "Empty"\n\n# Of D.\nevent "D"\n\nevent "E"');
    expect(edited.path).toEqual([5]);
  });

  it("puts an event in the section chosen in its dialog, or out of all", () => {
    const sheet = read(SHEET);
    expect(outline(moveToSection(sheet, D, undefined))).toBe("A Gems 1B 2C 1Inside D Empty E");
    expect(outline(moveToSection(sheet, D, GEMS))).toBe("A Gems 1B 2C 1Inside 1D Empty E");
    expect(text(moveToSection(sheet, D, INSIDE))).toBe(SHEET);
    expect(text(moveToSection(sheet, A, undefined))).toBe(SHEET);
  });
});

describe("setJoin", () => {
  const event = (...words: string[]) =>
    `event\n${words.map((word, index) => `  ${word} A.${"abcde"[index]}()\n`).join("")}`;
  it.each([
    ["the whole group takes the word", 2, "xor", ["when", "xor", "xor", "when"]],
    ["a condition splits its group", 1, "condition", ["when", "when", "or", "when"]],
    ["a group joins the one above", 3, "xor", ["when", "xor", "xor", "xor"]],
  ] as const)("%s", (_, index, join, expected) => {
    const sheet = read(event("when", "or", "or", "when"));
    expect(text(setJoin(sheet, [0, index], join))).toBe(event(...expected));
  });
});

describe("colors", () => {
  it("are read from the start of a comment only, and written back", () => {
    const colors = { background: "#3f5a3f", text: "#f4f2ea" };
    expect(splitComment("[#3F5A3F #f4f2ea] Lives.\nTwo")).toEqual({ text: "Lives.\nTwo", colors });
    for (const plain of ["Lives. [#3f5a3f #f4f2ea]", "[#3f5a3f] Lives.", "[#3f5a3f #f4f2e] x"]) {
      expect(splitComment(plain)).toEqual({ text: plain, colors: undefined });
    }
    expect(joinComment("Lives.", colors)).toBe("[#3f5a3f #f4f2ea] Lives.");
    expect(joinComment(" ", colors)).toBe(" ");
    expect(joinComment("Lives.", undefined)).toBe("Lives.");
  });

  it("have the contrast of WCAG", () => {
    expect(contrastOf({ background: "#000000", text: "#ffffff" })).toBeCloseTo(21);
    expect(contrastOf({ background: "#777777", text: "#ffffff" })).toBeCloseTo(4.48, 2);
    expect(contrastOf({ background: "#123456", text: "#123456" })).toBe(1);
  });
});
