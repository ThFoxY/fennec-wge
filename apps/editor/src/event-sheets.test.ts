import { parseEventLine } from "@fennec-wge/compiler";
import { describe, expect, it } from "vitest";
import { addBlock, NEW_EVENT, removeItem } from "./event-edits.ts";
import { editSheet, readSheet, sheetContext, sheetText } from "./event-sheets.ts";
import { memoryStorage } from "./memory-storage.fixture.ts";
import { type OpenProject, openProject, undo } from "./open-project.ts";

async function sample() {
  const open = await openProject(memoryStorage().storage);
  const sceneId = open.project?.scenes.find(({ definition }) => definition.name === "Level 1")
    ?.definition.id;
  if (sceneId === undefined) throw new Error("The sample has this scene");
  return { open, sceneId };
}
const text = (open: OpenProject, sceneId: string | undefined) =>
  open.project && sheetText(open.project, sceneId);

describe("editSheet", () => {
  it("gives new events an ID, as one edit", async () => {
    const { open, sceneId } = await sample();
    const edited = editSheet(open, sceneId, (sheet) => addBlock(sheet, NEW_EVENT).sheet);
    expect(text(edited, sceneId)).toMatch(/event [0-9a-z]{12}\n$/);
    expect(edited.problems).toEqual([]);
    expect(undo(edited).current.files).toEqual(open.current.files);
  });

  it("makes the file of a sheet with its first event, and removes it with its last", async () => {
    const { open, sceneId } = await sample();
    const path = "scenes/level-1/level-1.events";
    const empty = editSheet(open, sceneId, () => ({ items: [] }));
    expect(empty.current.files.has(path)).toBe(false);
    const added = editSheet(empty, sceneId, (sheet) => addBlock(sheet, NEW_EVENT).sheet);
    expect(added.current.files.has(path)).toBe(true);
    const removed = editSheet(added, sceneId, (sheet) => removeItem(sheet, [0]).sheet);
    expect(removed.current.files.has(path)).toBe(false);
  });

  it("keeps a comment left last in an event, for what comes after it", async () => {
    const { open, sceneId } = await sample();
    const comment = "  # Apart.\n\n";
    const from = (body: string) =>
      editSheet(open, sceneId, () => readSheet(`event k3x9w2a7p1qd\n${body}\nevent\n`).sheet);
    const line = from(`${comment}  do Coin.destroy()\n`);
    const removed = editSheet(line, sceneId, (sheet) => removeItem(sheet, [0, 1]).sheet);
    expect(removed.problems).toEqual([]);
    expect(text(removed, sceneId)).toMatch(/^event k3x9w2a7p1qd\n# Apart\.\n\nevent /);
  });

  it.each(["or Player.isNear(Coin, 5)", "return 1"])(
    "refuses %j where it cannot be",
    async (line) => {
      const { open, sceneId } = await sample();
      const misplaced = parseEventLine(line);
      if (!("line" in misplaced)) throw new Error(misplaced.error);
      expect(() =>
        editSheet(open, sceneId, (sheet) => ({
          items: addBlock(sheet, NEW_EVENT).sheet.items.map((item) =>
            item.kind === "event" ? { ...item, body: [misplaced.line, ...item.body] } : item,
          ),
        })),
      ).toThrow(/level-1\.events, line 4: /);
    },
  );

  it("refuses events in the shared functions, and a scene that is gone", async () => {
    const { open } = await sample();
    const add = (sheet: Parameters<typeof addBlock>[0]) => addBlock(sheet, NEW_EVENT).sheet;
    expect(() => editSheet(open, undefined, add)).toThrow("functions.events holds functions only");
    expect(() => editSheet(open, "n0t4sc3n3000", add)).toThrow("no longer here");
  });
});

describe("readSheet", () => {
  it("says when it leaves lines out", () => {
    expect(readSheet("event\n").note).toBe("");
    expect(readSheet("event\n  oops\n").note).toContain("Lines with a mistake");
    const long = readSheet("event\n".repeat(5001));
    expect(long.sheet.items).toEqual([]);
    expect(long.note).toContain("more than 5000 lines");
    const nested = (levels: number) =>
      Array.from({ length: levels }, (_, level) => `${"  ".repeat(level)}event\n`).join("");
    expect(readSheet(nested(33)).isTooLong).toBe(false);
    expect(readSheet(nested(34)).isTooLong).toBe(true);
    expect(readSheet(`# ${"a".repeat(1_000_000)}\n`).isTooLong).toBe(true);
  });
});

it("offers the shared functions to scenes, and no scene variable to shared functions", async () => {
  const { open, sceneId } = await sample();
  if (open.project === undefined) throw new Error("The sample opens");
  const project = { ...open.project, functions: "function clear()\n" };
  const { sheet } = readSheet("function own()\n");
  const names = sheetContext(project, sceneId, sheet).functions.map(({ name }) => name);
  expect(names).toEqual(["own", "clear"]);
  expect(sheetContext(project, undefined, sheet).sceneVariables).toEqual({});
});
