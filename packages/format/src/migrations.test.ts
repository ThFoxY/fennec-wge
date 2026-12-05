import { describe, expect, it } from "vitest";
import type { JsonValue } from "./canonical-json.ts";
import {
  MANIFEST_PATH,
  MIGRATIONS,
  type Migration,
  migrateDocuments,
  readFormatVersion,
  UnsupportedVersionError,
} from "./migrations.ts";
import { CURRENT_FORMAT_VERSION } from "./schemas.ts";

type Documents = Map<string, JsonValue>;

/** Test migration 1 → 2: renames the manifest key "title" to "name". */
const RENAME_TITLE: Migration = {
  from: 1,
  description: 'Rename "title" to "name" in fennec.json',
  migrate: (documents) => {
    const { title, ...rest } = documents.get(MANIFEST_PATH) as Record<string, JsonValue>;
    documents.set(MANIFEST_PATH, { ...rest, name: title ?? null });
    return documents;
  },
};

/** Test migration 2 → 3: moves every object file into a "things" folder. */
const MOVE_OBJECTS: Migration = {
  from: 2,
  description: "Move objects/ to things/",
  migrate: (documents) =>
    new Map([...documents].map(([path, value]) => [path.replace(/^objects\//, "things/"), value])),
};

function projectAt(version: JsonValue): Documents {
  return new Map<string, JsonValue>([
    [MANIFEST_PATH, { formatVersion: version, title: "Game", settings: { width: 1 } }],
    ["objects/a.object.json", { id: "a", properties: { list: [1, { deep: true }] } }],
  ]);
}

const options = { migrations: [MOVE_OBJECTS, RENAME_TITLE], targetVersion: 3 };

describe("migrateDocuments", () => {
  it("applies every migration in order and sets the format version", () => {
    const result = migrateDocuments(projectAt(1), options);
    expect(result.fromVersion).toBe(1);
    expect(result.applied).toEqual([RENAME_TITLE.description, MOVE_OBJECTS.description]);
    expect(Object.fromEntries(result.documents)).toEqual({
      [MANIFEST_PATH]: { formatVersion: 3, name: "Game", settings: { width: 1 } },
      "things/a.object.json": { id: "a", properties: { list: [1, { deep: true }] } },
    });
  });

  it("starts from the project's version", () => {
    const result = migrateDocuments(projectAt(2), options);
    expect(result.applied).toEqual([MOVE_OBJECTS.description]);
    expect(result.documents.get(MANIFEST_PATH)).toMatchObject({ formatVersion: 3, title: "Game" });
  });

  it("returns the same documents when the project is current", () => {
    const documents = projectAt(3);
    const result = migrateDocuments(documents, options);
    expect(result.documents).toBe(documents);
    expect(result.applied).toEqual([]);
  });

  it("never changes the input documents", () => {
    const documents = projectAt(1);
    const before = JSON.stringify([...documents]);
    const mutating: Migration = {
      from: 1,
      description: "Change everything in place",
      migrate: (copy) => {
        const object = copy.get("objects/a.object.json") as { properties: { list: unknown[] } };
        object.properties.list.push(2);
        copy.delete("objects/a.object.json");
        return copy;
      },
    };
    migrateDocuments(documents, { migrations: [mutating], targetVersion: 2 });
    expect(JSON.stringify([...documents])).toBe(before);
  });

  it("keeps a __proto__ key as data when copying", () => {
    const documents = new Map<string, JsonValue>([
      [MANIFEST_PATH, JSON.parse('{"formatVersion": 1, "__proto__": {"x": 1}}') as JsonValue],
    ]);
    const identity: Migration = { from: 1, description: "Nothing", migrate: (copy) => copy };
    const result = migrateDocuments(documents, { migrations: [identity], targetVersion: 2 });
    const manifest = result.documents.get(MANIFEST_PATH) as object;
    expect(Object.keys(manifest).sort()).toEqual(["__proto__", "formatVersion"]);
    expect(Object.getPrototypeOf(manifest)).toBe(Object.prototype);
  });

  it("refuses a project newer than this Fennec", () => {
    expect(() => migrateDocuments(projectAt(4), options)).toThrow(UnsupportedVersionError);
    expect(() => migrateDocuments(projectAt(4), options)).toThrow(
      /format version 4, but this Fennec reads versions up to 3/,
    );
  });

  it("fails loudly when a migration is missing or duplicated", () => {
    expect(() =>
      migrateDocuments(projectAt(1), { migrations: [RENAME_TITLE], targetVersion: 3 }),
    ).toThrow(/exactly one migration from format version 2, found 0/);
    expect(() =>
      migrateDocuments(projectAt(1), {
        migrations: [RENAME_TITLE, RENAME_TITLE],
        targetVersion: 2,
      }),
    ).toThrow(/found 2/);
  });

  it("fails loudly when a migration breaks the manifest", () => {
    const broken: Migration = {
      from: 1,
      description: "Delete the manifest",
      migrate: (copy) => {
        copy.delete(MANIFEST_PATH);
        return copy;
      },
    };
    expect(() =>
      migrateDocuments(projectAt(1), { migrations: [broken], targetVersion: 2 }),
    ).toThrow(/removed or broke fennec\.json/);
  });

  it("uses the real migrations and current version by default", () => {
    expect(MIGRATIONS).toHaveLength(CURRENT_FORMAT_VERSION - 1);
    const result = migrateDocuments(projectAt(CURRENT_FORMAT_VERSION));
    expect(result.applied).toEqual([]);
  });
});

describe("readFormatVersion", () => {
  it("reads a positive whole number up to the newest version", () => {
    expect(readFormatVersion({ formatVersion: 1 })).toBe(1);
    expect(readFormatVersion({ formatVersion: 7 }, 7)).toBe(7);
  });

  it("refuses a version newer than this Fennec, by default the current one", () => {
    expect(() => readFormatVersion({ formatVersion: CURRENT_FORMAT_VERSION + 1 })).toThrow(
      UnsupportedVersionError,
    );
    expect(() => readFormatVersion({ formatVersion: 8 }, 7)).toThrow(/version 8.*up to 7/);
  });

  it.each<[JsonValue | undefined, string]>([
    [undefined, "nothing"],
    [null, "nothing"],
    [[], "nothing"],
    [{}, "nothing"],
    [{ formatVersion: "1" }, '"1"'],
    [{ formatVersion: 0 }, "0"],
    [{ formatVersion: 1.5 }, "1.5"],
  ])("rejects the manifest %j", (manifest, found) => {
    expect(() => readFormatVersion(manifest)).toThrow(UnsupportedVersionError);
    expect(() => readFormatVersion(manifest)).toThrow(`found ${found}`);
  });
});
