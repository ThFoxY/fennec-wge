import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { zipStorage } from "./zip-storage.ts";

const noDownload = () => {
  throw new Error("Nothing should be downloaded");
};

const zip = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])));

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
    for (let time = 0; time < 2; time++) {
      const storage = zipStorage("a.zip", zip({ "fennec.json": "{}" }), async (_, content) => {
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
