import { describe, expect, it } from "vitest";
import { memoryStorage } from "./memory-storage.fixture.ts";
import { isTooLarge, type ObjectDraft, toChange, toDraft } from "./object-draft.ts";
import { openProject } from "./open-project.ts";

async function sampleObject(name: string) {
  const open = await openProject(memoryStorage().storage);
  const object = open.project?.objects.find((candidate) => candidate.name === name);
  if (object === undefined) throw new Error(`The sample has no ${name}`);
  return object;
}

describe("an object in its dialog", () => {
  it.each(["Player", "Coin", "Ground", "ScoreDisplay"])(
    "gives %s back as it was when nothing changes",
    async (name) => {
      const object = await sampleObject(name);
      const change = toChange(toDraft(object), object);
      expect(change).toMatchObject({ name, properties: object.properties, behaviors: [] });
      expect(change.properties).toEqual(object.properties);
      expect(change.renamedAnimations?.size ?? 0).toBe(0);
    },
  );

  it("follows the start animation when its name changes, and says which names changed", async () => {
    const object = await sampleObject("Player");
    const draft = toDraft(object);
    const animations = draft.animations.map((row) =>
      row.name === "idle" ? { ...row, name: "rest" } : row,
    );
    const change = toChange({ ...draft, animations }, object);
    expect(change.properties["startAnimation"]).toBe("rest");
    expect(change.renamedAnimations).toEqual(new Map([["idle", "rest"]]));
  });

  it("refuses the name of an animation removed in the same edit", async () => {
    const object = await sampleObject("Player");
    const draft = toDraft(object);
    const animations = draft.animations
      .filter(({ name }) => name !== "run")
      .map((row) => (row.name === "idle" ? { ...row, name: "run" } : row));
    expect(() => toChange({ ...draft, animations }, object)).toThrow(
      '"run" is the name of one you removed. Apply the removal first, then rename "idle"',
    );
  });

  it("says when an object holds more than the dialog can show", async () => {
    const object = await sampleObject("Player");
    const frame = { image: "assets/sprites/fennec.png", cell: 0 };
    const withFrames = (length: number) => ({
      ...object,
      properties: {
        animations: { idle: { fps: 1, loop: true, frames: Array(length).fill(frame) } },
        startAnimation: "idle",
      },
    });
    expect(isTooLarge(withFrames(5000))).toBe(false);
    expect(isTooLarge(withFrames(5001))).toBe(true);
  });

  it("refuses two animations of one name, and one without a frame", async () => {
    const object = await sampleObject("Player");
    const draft = toDraft(object);
    const changed = (values: object): ObjectDraft => ({
      ...draft,
      animations: draft.animations.map((row) => ({ ...row, ...values })),
    });
    expect(() => toChange(changed({ name: "run" }), object)).toThrow(
      'Two animations are named "run"',
    );
    expect(() => toChange(changed({ frames: [] }), object)).toThrow("has no frame: add one");
    expect(() => toChange(changed({ name: " " }), object)).toThrow("has no name: give it one");
  });
});
