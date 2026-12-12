import { readFixtureProject } from "@fennec-wge/test-utils";
import { describe, expect, it } from "vitest";
import { formatProject } from "./format-project.ts";
import { loadProject } from "./load-project.ts";

const SAMPLE = readFixtureProject("sample");

function sampleWith(changes: Record<string, string | undefined>): Map<string, string> {
  const files = new Map(SAMPLE);
  for (const [path, text] of Object.entries(changes)) {
    if (text === undefined) files.delete(path);
    else files.set(path, text);
  }
  return files;
}

/** Applies a format result to files, as the CLI does on disk. */
function apply(files: ReadonlyMap<string, string>, result: ReturnType<typeof formatProject>) {
  const next = new Map(files);
  for (const path of result.remove) next.delete(path);
  for (const [path, text] of result.write) next.set(path, text);
  return next;
}

describe("formatProject", () => {
  it("changes nothing in a canonical project", () => {
    expect(formatProject(SAMPLE)).toEqual({ ok: true, problems: [], write: new Map(), remove: [] });
  });

  it("rewrites non-canonical files and nothing else", () => {
    const player = SAMPLE.get("objects/player.object.json") ?? "";
    const result = formatProject(
      sampleWith({
        "objects/player.object.json": player.replaceAll("\n", "\r\n").replace("120", "120.0"),
      }),
    );
    expect(result.ok).toBe(true);
    expect([...result.write]).toEqual([["objects/player.object.json", player]]);
    expect(result.remove).toEqual([]);
  });

  it("moves files whose name changed, with the scene's event sheet", () => {
    const level = SAMPLE.get("scenes/level-1/scene.json") ?? "";
    const files = sampleWith({
      "scenes/level-1/scene.json": level.replace('"Level 1"', '"Forest"'),
    });
    const result = formatProject(files);
    expect([...result.write.keys()]).toEqual([
      "scenes/forest/forest.events",
      "scenes/forest/instances.jsonl",
      "scenes/forest/scene.json",
    ]);
    expect(result.remove).toEqual([
      "scenes/level-1/instances.jsonl",
      "scenes/level-1/level-1.events",
      "scenes/level-1/scene.json",
    ]);
    const formatted = apply(files, result);
    expect(loadProject(formatted).problems).toEqual([]);
    expect(formatProject(formatted).write.size).toBe(0);
  });

  it("creates missing generated files and instances files", () => {
    const result = formatProject(
      sampleWith({ ".gitignore": undefined, "scenes/game-over/instances.jsonl": undefined }),
    );
    expect(result.ok).toBe(true);
    expect([...result.write.keys()]).toEqual([".gitignore", "scenes/game-over/instances.jsonl"]);
    expect(result.write.get("scenes/game-over/instances.jsonl")).toBe("");
  });

  it("never touches unknown files, images or other assets", () => {
    const files = sampleWith({ "objects/notes.txt": "x", "assets/music.ogg": "x" });
    const result = formatProject(files);
    expect(result.ok).toBe(true);
    expect(result.write.size).toBe(0);
    expect(result.remove).toEqual([]);
    expect(result.problems.map((problem) => problem.code)).toEqual(["unknown-file"]);
  });

  it("writes the default settings of an image that has none", () => {
    const result = formatProject(sampleWith({ "assets/a.png": "x" }));
    expect(result.ok).toBe(true);
    expect([...result.write]).toEqual([
      ["assets/a.png.json", '{\n  "filtering": "project",\n  "grid": null\n}\n'],
    ]);
    expect(result.remove).toEqual([]);
  });

  it("passes the property check on", () => {
    const result = formatProject(SAMPLE, {
      checkProperties: () => [{ path: [], message: "Wrong", code: "invalid-value" }],
    });
    expect(result.ok).toBe(false);
    expect(result.write.size).toBe(0);
  });

  it("changes nothing when a problem cannot be fixed", () => {
    const files = sampleWith({ "objects/coin.object.json": "{", ".gitignore": undefined });
    const result = formatProject(files);
    expect(result.ok).toBe(false);
    expect(result.write.size).toBe(0);
    expect(result.remove).toEqual([]);
    expect(result.problems.map((problem) => problem.code)).toEqual(["json-syntax"]);
  });

  it("changes nothing when names collide", () => {
    const coin = SAMPLE.get("objects/coin.object.json") ?? "";
    const result = formatProject(
      sampleWith({ "objects/coin.object.json": coin.replace('"Coin"', '"Player"') }),
    );
    expect(result.ok).toBe(false);
    expect(result.problems.map((problem) => problem.code)).toContain("duplicate-name");
  });
});
