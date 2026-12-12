import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runHeadless } from "@fennec-wge/runtime";
import { describe, expect, it } from "vitest";
import {
  ARENA,
  BOUNCING_INPUTS,
  bouncingSimulation,
  runBouncingSimulation,
  START_SQUARES,
} from "./bouncing-simulation.ts";
import { runHeadlessDemo } from "./headless-demo.ts";

describe("the bouncing simulation", () => {
  it("gives the same hash for the same seed and inputs", () => {
    expect(runBouncingSimulation(42).hash).toBe(runBouncingSimulation(42).hash);
  });

  it("gives another hash for another seed, or without the key presses", () => {
    const reference = runBouncingSimulation(42).hash;
    expect(runBouncingSimulation(7).hash).not.toBe(reference);
    expect(runHeadless({ ...bouncingSimulation(42), ticks: 600 }).hash).not.toBe(reference);
  });

  it("keeps squares in the arena, and adds one for each press of N", () => {
    const { game } = runBouncingSimulation(42);
    // Two presses of N; expired squares are replaced one for one.
    expect(game.world.size).toBe(START_SQUARES + 2);
    const state = game.world.toPlain() as {
      entities: [number, { position: { x: number; y: number } }][];
    };
    for (const [, { position }] of state.entities) {
      expect(position.x).toBeGreaterThanOrEqual(0);
      expect(position.x).toBeLessThanOrEqual(ARENA.width);
      expect(position.y).toBeGreaterThanOrEqual(0);
      expect(position.y).toBeLessThanOrEqual(ARENA.height);
    }
    // Squares live 2 to 8 seconds: after 10 seconds, some were replaced.
    expect(state.entities.at(-1)?.[0]).toBeGreaterThan(START_SQUARES + 2);
  });

  it("drops the inputs past the last tick when run shorter", () => {
    expect(Math.max(...BOUNCING_INPUTS.keys())).toBeGreaterThan(100);
    expect(runBouncingSimulation(42, 100).game.tick).toBe(100);
  });
});

describe("the headless demo", () => {
  it("prints three hashes, the first two equal, and succeeds", () => {
    const lines: string[] = [];
    expect(runHeadlessDemo((line) => lines.push(line))).toBe(true);
    expect(lines).toHaveLength(6);
    const hashes = lines.slice(1, 4).map((line) => /: ([0-9a-f]{64}) /.exec(line)?.[1]);
    expect(hashes[0]).toBeDefined();
    expect(hashes[0]).toBe(hashes[1]);
    expect(hashes[2]).not.toBe(hashes[0]);
    expect(lines[4]).toMatch(/^Runs 1 and 2 give the same hash/);
  });

  // Spawning node can take more than 5 s when the pre-push hook runs every check at once.
  it("runs as a command and exits with code 0", { timeout: 30_000 }, () => {
    const bin = fileURLToPath(new URL("./headless-demo-bin.ts", import.meta.url));
    const result = spawnSync(process.execPath, ["--conditions=@fennec-wge/source", bin], {
      encoding: "utf8",
    });
    // stderr is not checked to be empty: some Node.js 24 versions warn about type stripping.
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/^Fennec headless demo: 20 bouncing squares/);
  });
});
