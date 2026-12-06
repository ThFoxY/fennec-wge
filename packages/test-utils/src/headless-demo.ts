/**
 * The headless demo behind `pnpm demo:headless`, M2's acceptance test: the sample
 * simulation runs twice with the same seed and inputs, then once with another seed, and
 * the state hashes show that the runtime is deterministic.
 */
import { TICK_RATE } from "@fennec-wge/runtime";
import { runBouncingSimulation, START_SQUARES } from "./bouncing-simulation.ts";

const TICKS = 600;
const SEED = 42;
const OTHER_SEED = 7;

/**
 * Runs the demo and prints its report, one line at a time. Returns true when runs 1 and 2
 * give the same hash and run 3 another one.
 */
export function runHeadlessDemo(print: (line: string) => void): boolean {
  print(
    `Fennec headless demo: ${START_SQUARES} bouncing squares, scripted key presses, ${TICKS} ticks (${TICKS / TICK_RATE} seconds of game time).`,
  );
  const runs = [SEED, SEED, OTHER_SEED].map((seed, index) => {
    const { game, hash } = runBouncingSimulation(seed, TICKS);
    print(`Run ${index + 1}, seed ${seed}: ${hash} (${game.world.size} squares)`);
    return hash;
  });
  const [first, second, third] = runs;
  const same = first === second;
  const different = third !== first;
  print(
    same
      ? "Runs 1 and 2 give the same hash: the simulation is deterministic."
      : "FAILED: runs 1 and 2 give different hashes, so the simulation is not deterministic.",
  );
  print(
    different
      ? "Run 3 gives another hash: the seed changes the game."
      : "FAILED: run 3 gives the same hash as run 1, so the seed is ignored.",
  );
  return same && different;
}
