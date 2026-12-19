import { readFixtureProject } from "@fennec-wge/test-utils";
import { describe, expect, it } from "vitest";
import { toCanonicalJson } from "./canonical-json.ts";
import { loadProject } from "./load-project.ts";
import { formatProblem } from "./problems.ts";
import { classifyPath, replayPath } from "./project-paths.ts";
import { checkpointCount } from "./replays.ts";
import { saveProject } from "./save-project.ts";

const SAMPLE = readFixtureProject("sample");
const SCENE_ID = (JSON.parse(SAMPLE.get("fennec.json") ?? "{}") as { startSceneId: string })
  .startSceneId;
const HASH = "a".repeat(64);

const REPLAY = {
  checkpoints: [HASH],
  hash: HASH,
  inputs: [
    {
      events: [{ code: "ArrowRight", device: "keyboard", key: "arrowright", type: "down" }],
      tick: 0,
    },
    {
      events: [{ code: "ArrowRight", device: "keyboard", key: "arrowright", type: "up" }],
      tick: 90,
    },
  ],
  sceneId: SCENE_ID,
  seed: 1,
  ticks: 120,
};

/** The sample project with these replays, by name. */
function withReplays(replays: Record<string, unknown>): Map<string, string> {
  const files = new Map(SAMPLE);
  for (const [name, replay] of Object.entries(replays)) {
    files.set(replayPath(name), typeof replay === "string" ? replay : toCanonicalJson(replay));
  }
  return files;
}

const problemsOf = (files: ReadonlyMap<string, string>) =>
  loadProject(files).problems.map(formatProblem);

describe("replay files", () => {
  it("are named from their file, loaded, and saved byte for byte", () => {
    const files = withReplays({ "walk-right": REPLAY });
    const { project, problems } = loadProject(files);
    expect(problems).toEqual([]);
    expect(project?.replays).toEqual([{ name: "walk-right", ...REPLAY }]);
    if (project === undefined) throw new Error("The project must load");
    expect(saveProject(project, files).get("replays/walk-right.replay.json")).toBe(
      files.get("replays/walk-right.replay.json"),
    );
  });

  it("are only .replay.json files with a lower-case name, directly in replays/", () => {
    expect(classifyPath("replays/level-1.replay.json")).toEqual({
      kind: "replay",
      name: "level-1",
    });
    for (const path of [
      "replays/Level.replay.json",
      "replays/a--b.replay.json",
      "replays/.replay.json",
      "replays/notes.json",
      "replays/old/run.replay.json",
    ]) {
      expect(classifyPath(path), path).toEqual({ kind: "unknown" });
    }
  });

  it("report a .replay.json file with a name fennec test cannot run", () => {
    const files = new Map(SAMPLE);
    files.set("replays/desert (1).replay.json", toCanonicalJson(REPLAY));
    files.set("replays/old/run.replay.json", toCanonicalJson(REPLAY));
    expect(problemsOf(files)).toEqual([
      "replays/desert (1).replay.json  error  invalid-value  A replay's name is lower-case letters and digits joined by hyphens, such as jump-wall.replay.json: rename this file so fennec test runs it",
      "replays/old/run.replay.json  warning  unknown-file  This file is not part of the Fennec project format; Fennec ignores it",
    ]);
  });

  it("may wait for their hashes", () => {
    const files = withReplays({ draft: { ...REPLAY, hash: null, checkpoints: [] } });
    expect(problemsOf(files)).toEqual([]);
  });

  it("report a scene that does not exist, at its line", () => {
    const files = withReplays({ lost: { ...REPLAY, sceneId: "nosuchscene0" } });
    expect(problemsOf(files)).toEqual([
      'replays/lost.replay.json:30:14  error  broken-reference  The scene "nosuchscene0" this replay starts in does not exist',
    ]);
  });

  it("report ticks out of order or past the end, and a wrong number of checkpoints", () => {
    const [first, second] = REPLAY.inputs as [
      (typeof REPLAY.inputs)[number],
      (typeof REPLAY.inputs)[number],
    ];
    const files = withReplays({
      order: { ...REPLAY, inputs: [second, first] },
      late: { ...REPLAY, inputs: [first, { ...second, tick: 120 }] },
      count: { ...REPLAY, checkpoints: [] },
      waiting: { ...REPLAY, hash: null },
      empty: { ...REPLAY, inputs: [{ events: [], tick: 3 }] },
    });
    expect(problemsOf(files)).toEqual([
      "replays/count.replay.json:2:18  error  invalid-value  checkpoints: Expected 1 checkpoints for 120 ticks: one every 60 ticks before the last",
      "replays/empty.replay.json:8:17  error  invalid-value  inputs[0].events: Expected at least one event: leave out ticks without input",
      "replays/late.replay.json:27:15  error  invalid-value  inputs[1].tick: Expected a tick before 120: the replay runs ticks 0 to 119",
      "replays/order.replay.json:27:15  error  invalid-value  inputs[1].tick: Expected a tick after the one before: one entry per tick, in order",
      "replays/waiting.replay.json:2:18  error  invalid-value  checkpoints: Expected no checkpoints while the hash is null",
    ]);
  });

  it("count one checkpoint every 60 ticks before the last tick", () => {
    expect([1, 60, 61, 120, 121].map(checkpointCount)).toEqual([0, 0, 1, 1, 2]);
  });
});
