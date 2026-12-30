import {
  type EventLine,
  formatEventLine,
  formatEventSheet,
  parseEventLine,
  parseEventSheet,
} from "@fennec-wge/compiler";
import { describe, expect, it } from "vitest";
import {
  addBlock,
  addLine,
  addSubEvent,
  changeEvent,
  commentAt,
  duplicateBlock,
  type Edited,
  eventSettings,
  moveItem,
  moveItemBy,
  NEW_EVENT,
  removeItem,
  replaceItem,
  setComment,
} from "./event-edits.ts";
import { itemAt, type Path } from "./event-tree.ts";

const SHEET = `# About the whole sheet.

# Walks.
event k3x9w2a7p1qd "Walk"
  when A.a()
  # Or this one.
  or A.b()
  when A.c()
  do A.d()

  # Inside.
  event q8m2c5v0b7ne
    do A.e()

event 7tq0h2kd9w1c "Last"
  do A.f()
  do A.g()
`;
const WALK = [2];
const LAST = [3];

const read = (text: string) => parseEventSheet(text).sheet;
const line = (text: string): EventLine => {
  const result = parseEventLine(text);
  if ("error" in result) throw new Error(result.error);
  return result.line;
};
const text = ({ sheet }: Edited) => formatEventSheet(sheet);
/** What the path of an edit points at, in the text read again. */
const shown = (edited: Edited) => {
  const item = edited.path && itemAt(read(text(edited)), edited.path);
  return item && formatEventSheet({ items: [{ ...item, body: [] } as never] }).trim();
};
/** The lines of an edit, or of the sheet, from one to another. */
const lines = (all: string, from: number, to: number) => all.split("\n").slice(from - 1, to);

describe("moveItemBy", () => {
  const ACTIONS = `event k3x9w2a7p1qd
  do A.a()
  # Second.
  do A.b()
  do A.c()
`;
  const names = ({ sheet }: Edited) => text({ sheet, path: undefined }).match(/A\.\w/g)?.join(" ");

  it("moves an action several places, with its comment, and gives where it is", () => {
    const down = moveItemBy(read(ACTIONS), [0, 0], 2);
    expect(names(down)).toBe("A.b A.c A.a");
    expect(down.path).toEqual([0, 3]);
    const back = moveItemBy(down.sheet, [0, 3], -2);
    expect(text(back)).toBe(ACTIONS);
  });

  it("stops at the end, and changes nothing for 0 places", () => {
    expect(names(moveItemBy(read(ACTIONS), [0, 0], 9))).toBe("A.b A.c A.a");
    expect(text(moveItemBy(read(ACTIONS), [0, 2], 0))).toBe(ACTIONS);
  });
});

describe("moveItem", () => {
  it("moves an event with its comments, and leaves the others and the layout", () => {
    const edited = moveItem(read(SHEET), LAST, -1);
    expect(text(edited)).toBe(`# About the whole sheet.

event 7tq0h2kd9w1c "Last"
  do A.f()
  do A.g()

# Walks.
event k3x9w2a7p1qd "Walk"
${lines(SHEET, 5, 13).join("\n")}
`);
    expect(shown(edited)).toBe('event 7tq0h2kd9w1c "Last"');
    expect(text(moveItem(edited.sheet, edited.path as Path, 1))).toBe(SHEET);
  });

  it("moves a when with its or lines, so that the event tests the same", () => {
    const edited = moveItem(read(SHEET), [2, 3], -1);
    expect(lines(text(edited), 5, 8)).toEqual([
      "  when A.c()",
      "  when A.a()",
      "  # Or this one.",
      "  or A.b()",
    ]);
    expect(shown(edited)).toBe("when A.c()");
    expect(text(moveItem(edited.sheet, [2, 0], 1))).toBe(SHEET);
  });

  it("moves an or in its group only, whose first line starts with when", () => {
    const edited = moveItem(read(SHEET), [2, 2], -1);
    expect(lines(text(edited), 5, 8)).toEqual([
      "  # Or this one.",
      "  when A.b()",
      "  or A.a()",
      "  when A.c()",
    ]);
    expect(shown(edited)).toBe("when A.b()");
    const last = moveItem(read(SHEET), [2, 2], 1);
    expect(text(last)).toBe(SHEET);
  });

  it("does nothing at the ends", () => {
    expect(text(moveItem(read(SHEET), WALK, -1))).toBe(SHEET);
    expect(text(moveItem(read(SHEET), [3, 1], 1))).toBe(SHEET);
    expect(text(moveItem(read(SHEET), [2, 4], -1))).toBe(SHEET);
    expect(text(moveItem(read(SHEET), [0], 1))).toBe(SHEET);
  });
});

/** Every body of up to five lines of these kinds that the parser accepts, four with `xor`. */
function* smallSheets(): Generator<string> {
  const kinds = ["  when A.a", "  or not A.b", "  xor A.x", "  # c", "  # apart\n", "  do A.d"];
  const bodies = function* (length: number, of: readonly string[]): Generator<string[]> {
    if (length === 0) yield [];
    else for (const body of bodies(length - 1, of)) for (const kind of of) yield [...body, kind];
  };
  for (let length = 1; length <= 5; length++) {
    const of = length < 5 ? kinds : kinds.filter((kind) => !kind.includes("xor"));
    for (const body of bodies(length, of)) {
      const written = body.map((row, index) => {
        const isCall = /A\.[a-z]$/.test(row);
        return isCall ? `${row}${index}()` : row.replace(/c$|apart/, (word) => word + index);
      });
      const sheet = `event\n${written.join("\n")}\nevent\n`;
      if (parseEventSheet(sheet).issues.length === 0) yield formatEventSheet(read(sheet));
    }
  }
}
const wordsOf = (all: string) =>
  all
    .split("\n")
    .filter(Boolean)
    .map((row) => row.trim().replace(/^(when|or|xor) /, ""))
    .sort();
/** The groups of tests of the first event, whatever their order. */
const groupsOf = (all: string) => {
  const [event] = read(all).items;
  const groups: string[][] = [];
  for (const item of event?.kind === "event" ? event.body : []) {
    if (item.kind === "condition") groups.push([]);
    if (item.kind === "condition" || item.kind === "or" || item.kind === "xor") {
      groups.at(-1)?.push(formatEventLine(item).replace(/^(when|or|xor) /, ""));
    }
  }
  return groups.map((group) => group.sort().join()).sort();
};

it("moves and removes any line of small events, and loses nothing else", () => {
  let count = 0;
  for (const sheet of smallSheets()) {
    const parsed = read(sheet);
    const [event] = parsed.items;
    if (event?.kind !== "event") continue;
    const [words, groups] = [wordsOf(sheet), groupsOf(sheet).join(";")];
    event.body.forEach((item, index) => {
      for (const step of [-1, 1] as const) {
        const moved = text(moveItem(parsed, [0, index], step));
        if (wordsOf(moved).join() !== words.join()) expect(moved).toBe(sheet);
        if (groupsOf(moved).join(";") !== groups) expect(moved).toBe(sheet);
        count++;
      }
      if (item.kind === "comment") return;
      const left = wordsOf(text(removeItem(parsed, [0, index])));
      const line = formatEventLine(item).replace(/^(when|or|xor) /, "");
      const gone = words.filter((word) => !left.includes(word));
      if (!gone.includes(line) || gone.some((word) => word !== line && !word.startsWith("# c"))) {
        expect(gone).toEqual([line]);
      }
    });
  }
  expect(count).toBeGreaterThan(1000);
});

describe("removeItem", () => {
  it("takes the comments of an event with it, not those apart", () => {
    const edited = removeItem(read(SHEET), WALK);
    expect(text(edited)).toBe(`# About the whole sheet.\n\n${lines(SHEET, 15, 18).join("\n")}`);
    expect(shown(edited)).toBe('event 7tq0h2kd9w1c "Last"');
    expect(text(removeItem(read(SHEET), [0]))).toBe(SHEET.slice(SHEET.indexOf("# Walks")));
  });

  it("keeps comments apart from the event that comes up", () => {
    const sheet = read("# Apart.\n\nevent\nevent\n  do A.f()\n");
    expect(text(removeItem(sheet, [1]))).toBe("# Apart.\n\nevent\n  do A.f()\n");
  });

  it("makes the or that follows a when start the group", () => {
    const sheet = read("event\n  when A.z()\n  when A.a()\n  or A.b()\n");
    expect(text(removeItem(sheet, [0, 1]))).toBe("event\n  when A.z()\n  when A.b()\n");
    expect(text(removeItem(sheet, [0, 2]))).toBe("event\n  when A.z()\n  when A.a()\n");
  });

  it("gives the event when its last line goes, and nothing when the sheet is empty", () => {
    expect(removeItem(read("event\n  do A.a()\n"), [0, 0]).path).toEqual([0]);
    const empty = removeItem(read("# Mine.\nevent\n"), [1]);
    expect(empty.path).toBeUndefined();
    expect(text(empty)).toBe("");
  });
});

describe("adding", () => {
  it("puts conditions after conditions, and actions after actions", () => {
    const condition = addLine(read(SHEET), WALK, line("or A.x()"));
    expect(lines(text(condition), 8, 10)).toEqual(["  when A.c()", "  or A.x()", "  do A.d()"]);
    expect(shown(condition)).toBe("or A.x()");
    const action = addLine(read(SHEET), WALK, line("do A.x()"));
    expect(lines(text(action), 9, 12)).toEqual(["  do A.d()", "  do A.x()", "", "  # Inside."]);
    const only = addLine(read("event\n  # In.\n  event\n"), [0], line("do A.x()"));
    expect(text(only)).toBe("event\n  do A.x()\n  # In.\n  event\n");
  });

  it("adds events after another, inside it, or at the end", () => {
    const sheet = read(SHEET);
    expect(text(addBlock(sheet, NEW_EVENT))).toBe(`${SHEET}\nevent\n`);
    expect(addBlock(sheet, NEW_EVENT, WALK).path).toEqual([3]);
    expect(addBlock(sheet, NEW_EVENT, [2, 6]).path).toEqual([2, 7]);
    // From its comment too, which stays with it.
    expect(addBlock(sheet, NEW_EVENT, [1]).path).toEqual([3]);
    expect(shown(addSubEvent(sheet, LAST))).toBe("event");
    expect(text(addBlock(read(""), NEW_EVENT))).toBe("event\n");
  });

  it("copies an event with its comments and sub-events, without their IDs", () => {
    const edited = duplicateBlock(read(SHEET), WALK);
    const copy = lines(SHEET, 3, 13)
      .join("\n")
      .replace(/ (k3x9w2a7p1qd|q8m2c5v0b7ne)/g, "");
    expect(text(edited)).toContain(`    do A.e()\n\n${copy}\n\nevent 7tq0h2kd9w1c`);
    expect(shown(edited)).toBe('event "Walk"');
  });
});

describe("changing", () => {
  it("replaces a line in its place", () => {
    const edited = replaceItem(read(SHEET), [2, 4], line("do A.x()"));
    expect(text(edited)).toBe(SHEET.replace("A.d()", "A.x()"));
  });

  it("changes the comments of an item, those apart, or removes them", () => {
    const sheet = read(SHEET);
    expect(commentAt(sheet, WALK)).toBe("Walks.");
    expect(commentAt(sheet, [0])).toBe("About the whole sheet.");
    const edited = setComment(sheet, WALK, "One\n\nTwo  \n");
    expect(text(edited)).toBe(SHEET.replace("# Walks.", "# One\n#\n# Two"));
    expect(shown(edited)).toBe('event k3x9w2a7p1qd "Walk"');
    expect(text(setComment(edited.sheet, edited.path as Path, " "))).toBe(
      SHEET.replace("# Walks.\n", ""),
    );
    expect(text(setComment(sheet, LAST, "New"))).toBe(
      SHEET.replace("event 7tq", "# New\nevent 7tq"),
    );
    expect(text(setComment(sheet, [0], ""))).toBe(SHEET.slice(SHEET.indexOf("# Walks")));
  });

  it("changes the name of an event, whether it runs, and its loop", () => {
    const sheet = read(SHEET);
    const event = itemAt(sheet, LAST);
    if (event?.kind !== "event") throw new Error("LAST is an event");
    expect(eventSettings(event)).toEqual({ name: "Last", disabled: false, forEach: "" });
    const looped = changeEvent(sheet, LAST, { name: " ", disabled: true, forEach: "Big coin" });
    expect(text(looped)).toBe(
      SHEET.replace(
        'event 7tq0h2kd9w1c "Last"',
        'disabled event 7tq0h2kd9w1c\n  for each "Big coin"',
      ),
    );
    const back = { name: "Last", disabled: false, forEach: "" };
    expect(text(changeEvent(looped.sheet, LAST, back))).toBe(SHEET);
  });
});
