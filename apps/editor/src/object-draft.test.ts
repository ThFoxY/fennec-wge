import { describe, expect, it } from "vitest";
import { memoryStorage } from "./memory-storage.fixture.ts";
import { type ObjectDraft, toChange, toDraft } from "./object-draft.ts";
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
      const change = toChange(toDraft(object), object.type);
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
    const change = toChange({ ...draft, animations }, object.type);
    expect(change.properties["startAnimation"]).toBe("rest");
    expect(change.renamedAnimations).toEqual(new Map([["idle", "rest"]]));
  });

  it("refuses two animations of one name, and one without a frame", async () => {
    const object = await sampleObject("Player");
    const draft = toDraft(object);
    const changed = (values: object): ObjectDraft => ({
      ...draft,
      animations: draft.animations.map((row) => ({ ...row, ...values })),
    });
    expect(() => toChange(changed({ name: "run" }), object.type)).toThrow(
      'Two animations are named "run"',
    );
    expect(() => toChange(changed({ frames: [] }), object.type)).toThrow("has no frame: add one");
  });
});
