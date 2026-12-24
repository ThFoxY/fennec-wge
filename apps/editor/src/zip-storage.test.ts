import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { zipStorage } from "./zip-storage.ts";

const noDownload = () => {
  throw new Error("Nothing should be downloaded");
};

const zip = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])));

/** A zip whose entries all claim to be empty and all point at the same stored bytes. */
function overlappingZip(names: readonly (string | Buffer)[], content: Uint8Array): Uint8Array {
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  const entries = names.map((text) => {
    const name = Buffer.from(text);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt32LE(content.length, 20);
    entry.writeUInt16LE(name.length, 28);
    return Buffer.concat([entry, name]);
  });
  const directory = Buffer.concat(entries);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(names.length, 8);
  end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(local.length + content.length, 16);
  return new Uint8Array(Buffer.concat([local, content, directory, end]));
}

describe("zipStorage", () => {
  it.each(["", "my-game/", "repo-main/games/one/"])(
    "finds the project in %j and keeps the other files",
    async (root) => {
      const downloads: Blob[] = [];
      const bytes = zip({
        [`${root}fennec.json`]: "{}",
        [`${root}old.txt`]: "old",
        [`${root}notes.md`]: "notes",
        "elsewhere/readme.md": "hello",
      });
      const storage = zipStorage("game.zip", bytes, (_, content) => downloads.push(content));
      expect((await storage.list()).has("fennec.json")).toBe(true);
      await storage.apply({
        write: new Map([["assets/a.txt", new Blob(["new"])]]),
        remove: ["old.txt"],
      });
      const [download] = downloads;
      const saved = unzipSync(new Uint8Array((await download?.arrayBuffer()) as ArrayBuffer));
      expect(Object.keys(saved).sort()).toEqual(
        [
          "elsewhere/readme.md",
          `${root}assets/a.txt`,
          `${root}fennec.json`,
          `${root}notes.md`,
        ].sort(),
      );
      expect((await storage.list()).has("old.txt")).toBe(false);
    },
  );

  it("gives the same bytes for the same project", async () => {
    const downloads: string[] = [];
    for (const files of [
      { "fennec.json": "{}", "a.txt": "a" },
      { "a.txt": "a", "fennec.json": "{}" },
    ]) {
      const storage = zipStorage("a.zip", zip(files), async (_, content) => {
        downloads.push(await content.text());
      });
      await storage.apply({ write: new Map(), remove: [] });
    }
    await expect.poll(() => downloads.length).toBe(2);
    expect(downloads[0]).toBe(downloads[1]);
  });

  it.each(["../evil.txt", "/evil.txt", "a\\..\\evil.txt", "C:/evil.txt", "a//b.txt", "a/./b"])(
    "refuses the unsafe name %j",
    (path) => {
      const bytes = zip({ "fennec.json": "{}", [path]: "" });
      expect(() => zipStorage("game.zip", bytes, noDownload)).toThrow(/unsafe name/);
    },
  );

  it("refuses a zip that unpacks to too much", () => {
    const bytes = zip({ "fennec.json": "{}", "assets/zeros.bin": "0".repeat(100_000) });
    expect(bytes.length).toBeLessThan(1000);
    expect(() => zipStorage("game.zip", bytes, noDownload, 50_000)).toThrow(/too large/);
  });

  it("does not trust the sizes a zip claims", () => {
    const content = new Uint8Array(10_000);
    const one = overlappingZip(["fennec.json"], content);
    expect(() => zipStorage("a.zip", one, noDownload)).not.toThrow();
    expect(() => zipStorage("a.zip", one, noDownload, 9_999)).toThrow(/too large/);
    const many = overlappingZip(["fennec.json", "a", "b"], content);
    expect(() => zipStorage("a.zip", many, noDownload)).toThrow(/files overlap/);
  });

  it("reads UTF-8 names, with or without the flag that says so", async () => {
    // Windows Explorer writes names without the flag, as the zip made by hand here.
    const unflagged = overlappingZip(["fennec.json", "épée.txt"], new Uint8Array());
    const names = await zipStorage("a.zip", unflagged, noDownload).list();
    expect([...names.keys()]).toEqual(["fennec.json", "épée.txt"]);
    const flagged = zip({ "fennec.json": "{}", "épée.txt": "", "Ã©.txt": "" });
    const kept = await zipStorage("a.zip", flagged, noDownload).list();
    expect([...kept.keys()].sort()).toEqual(["fennec.json", "Ã©.txt", "épée.txt"].sort());
  });

  it("refuses a name in an old encoding rather than garble it", () => {
    const bytes = overlappingZip(
      ["fennec.json", Buffer.from([0xa4, 0x2e, 0x74])],
      new Uint8Array(),
    );
    expect(() => zipStorage("a.zip", bytes, noDownload)).toThrow(/not in UTF-8/);
  });

  it("refuses a zip without a project, or with several", () => {
    expect(() => zipStorage("a.zip", zip({ "a.txt": "" }), noDownload)).toThrow(/no fennec\.json/);
    const two = zip({ "one/fennec.json": "{}", "two/fennec.json": "{}" });
    expect(() => zipStorage("a.zip", two, noDownload)).toThrow(/several projects/);
  });

  it("refuses a file that is not a zip", () => {
    expect(() => zipStorage("a.zip", strToU8("not a zip"), noDownload)).toThrow(
      /not a zip file Fennec can read/,
    );
  });
});
