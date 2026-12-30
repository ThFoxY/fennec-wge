import { loadProject } from "@fennec-wge/format";
import { describe, expect, it } from "vitest";
import { compileScene } from "./project-rules.ts";

const IDENTITY = {
  id: "p00000000001",
  slug: "game",
  author: "",
  description: "",
  version: "0.1.0",
  copyright: "",
  gameType: "empty",
  multiplayer: false,
};

/** A project of one scene, with these events. */
function project(events?: string) {
  const id = "t8c1n5v0zr6e";
  const size = { width: 320, height: 180 };
  const settings = { ...size, textureFiltering: "pixel" };
  const manifest = { formatVersion: 1, name: "Game", settings, ...IDENTITY, variables: {} };
  const layers = [{ id: "h2j6k8l1z3xc", name: "Main", followsCamera: true }];
  const scene = { id, name: "Main", style: "2d", order: 1, ...size, layers, variables: {} };
  const files = new Map([
    ["fennec.json", JSON.stringify(manifest)],
    ["scenes/main/scene.json", JSON.stringify({ ...scene, backgroundColor: "#000000" })],
    ["scenes/main/instances.jsonl", ""],
  ]);
  if (events !== undefined) files.set("scenes/main/main.events", events);
  const { project: loaded, problems } = loadProject(files);
  if (loaded === undefined) throw new Error(problems.map(({ message }) => message).join());
  return { project: loaded, id };
}

describe("compileScene", () => {
  it("gives a JavaScript module that imports nothing", () => {
    const { project: loaded, id } = project("event\n  do Nobody.destroy()\n");
    expect(() => compileScene(loaded, id)).toThrow(
      /^scenes\/main\/main\.events does not compile: /,
    );
    const empty = project("event\n");
    const code = compileScene(empty.project, empty.id);
    expect(code).toContain("export function createEventSystem(library) {");
    expect(code).not.toContain("import");
  });

  it("gives nothing for a scene without events, or one that is not there", () => {
    const { project: loaded, id } = project();
    expect(compileScene(loaded, id)).toBeUndefined();
    expect(compileScene(loaded, "missing")).toBeUndefined();
  });
});
