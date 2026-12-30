import { parseEventSheet } from "@fennec-wge/compiler";
import { describe, expect, it } from "vitest";
import {
  alwaysRuns,
  type BlockRow,
  cellsOf,
  columnsOf,
  type EventRow,
  rowsOf,
  titleOf,
} from "./event-rows.ts";

const SHEET = `# About the level.

# Takes coins.
event "Collect"
  # Close enough.
  when Player.isNear(Coin, 12)
  or Player.lives > 10
  when not Player.hasKey
  do Coin.destroy()
  # Counts.
  do game.score += 1
  do Player.lives += 1
  do heal(1)
  do Player.stop()

  disabled event
    for each Coin
    do Keyboard.reset()

    event "Deep"

  event
    do "Keyboard".hide()

function heal(points: number)
  return
`;
const BUILT_INS = new Set(["Keyboard"]);

const rows = rowsOf(parseEventSheet(SHEET).sheet);
const isBlockRow = (row: EventRow): row is BlockRow => row.kind === "block";
const blocks = rows.filter(isBlockRow);

describe("rowsOf", () => {
  it("numbers events in the order of the sheet, with those inside after their parent", () => {
    expect(
      rows.map((row) => [
        row.path.join("."),
        row.depth,
        row.kind === "block" ? titleOf(row) : row.kind === "comment" && row.comment,
      ]),
    ).toEqual([
      ["0", 0, "About the level."],
      ["1", 0, "Takes coins."],
      ["2", 0, "Event 1: Collect"],
      ["2.10", 1, "Event 2"],
      ["2.10.2", 2, "Event 3: Deep"],
      ["2.11", 1, "Event 4"],
      ["3", 0, "Function heal"],
    ]);
  });

  it("groups conditions joined with or, and keeps comments with their line", () => {
    const [collect] = blocks;
    expect(collect?.tests.map((group) => group.map(({ path }) => path.at(-1)))).toEqual([
      [1, 2],
      [3],
    ]);
    expect(collect?.tests[0]?.[0]).toMatchObject({ comment: "Close enough.", commentPath: [2, 0] });
    expect(collect?.acts.map(({ comment }) => comment)).toEqual(["", "Counts.", "", "", ""]);
  });

  it("turns off the events inside a disabled one", () => {
    expect(blocks.map(({ isOff }) => isOff)).toEqual([false, true, true, false, false]);
  });

  it("knows the events with no condition", () => {
    expect(blocks.map(alwaysRuns)).toEqual([false, true, true, true, true]);
  });

  it("gives nothing for an empty sheet", () => {
    expect(rowsOf({ items: [] })).toEqual([]);
  });
});

describe("the columns", () => {
  it("has the built-ins, the objects of the scene, then others that actions name", () => {
    const columns = columnsOf(rows, BUILT_INS, ["Player", "Door"]);
    expect(columns.map(({ kind, name }) => `${kind} ${name}`)).toEqual([
      "group Keyboard",
      "group Variables",
      "group Functions",
      "object Player",
      "object Door",
      "object Coin",
      // An object may have the name of a built-in, in quotes.
      "object Keyboard",
    ]);
  });

  it("puts each action in the column of what it changes, in order", () => {
    const cells = blocks.map((row) =>
      Object.fromEntries(
        [...cellsOf(row, BUILT_INS)].map(([key, lines]) => [
          key,
          lines.map(({ path }) => path.at(-1)),
        ]),
      ),
    );
    expect(cells).toEqual([
      {
        "object:Coin": [4],
        "group:Variables": [6],
        "object:Player": [7, 9],
        "group:Functions": [8],
      },
      { "group:Keyboard": [1] },
      {},
      { "object:Keyboard": [0] },
      { "group:Functions": [0] },
    ]);
  });
});
