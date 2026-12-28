/**
 * Runs a project's replays headless (docs/adr/0065): compiles the event sheet of each
 * replay's scene with the built-in plugins, replays its events and compares the hashes.
 */
import { type Project, type ProjectReplay, replayPath } from "@fennec-wge/format";
import {
  CORE_BEHAVIOR_TYPES,
  CORE_EVENT_PROVIDERS,
  CORE_OBJECT_TYPES,
} from "@fennec-wge/plugins-core";
import { createGame, type EventSystemFactory, runReplay, TICK_RATE } from "@fennec-wge/runtime";
import { compileScene } from "./project-rules.ts";

/** What running one replay gave. */
export type ReplayOutcome =
  | { readonly status: "passed" }
  /** The state differs after this tick. */
  | { readonly status: "failed"; readonly divergedAt: number }
  /** The replay had no hashes yet. */
  | { readonly status: "unhashed" }
  /** The game stopped with an error. */
  | { readonly status: "error"; readonly message: string };

/** One replay, what it gave, and the replay with the hashes this game reached. */
export interface ReplayRun {
  readonly path: string;
  readonly outcome: ReplayOutcome;
  /** The replay with the new hashes, or undefined when the game stopped. */
  readonly updated: ProjectReplay | undefined;
}

/** Runs every replay of a project that loaded without errors, in name order. */
export async function runReplays(project: Project): Promise<ReplayRun[]> {
  const sheets = new Map<string, Promise<EventSystemFactory | undefined>>();
  const runs: ReplayRun[] = [];
  for (const replay of project.replays ?? []) {
    const path = replayPath(replay.name);
    try {
      let events = sheets.get(replay.sceneId);
      if (events === undefined) {
        events = loadSheet(project, replay.sceneId);
        sheets.set(replay.sceneId, events);
      }
      const game = createGame({
        data: project,
        objectTypes: CORE_OBJECT_TYPES,
        behaviorTypes: CORE_BEHAVIOR_TYPES,
        providers: CORE_EVENT_PROVIDERS,
        seed: replay.seed,
        sceneId: replay.sceneId,
        ...withEvents(await events),
      });
      const result = runReplay(game, replay);
      const updated = {
        ...replay,
        checkpoints: result.replay.checkpoints,
        hash: result.replay.hash,
      };
      const outcome: ReplayOutcome =
        replay.hash === null
          ? { status: "unhashed" }
          : result.divergedAt === undefined
            ? { status: "passed" }
            : { status: "failed", divergedAt: result.divergedAt };
      runs.push({ path, outcome, updated });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      runs.push({ path, outcome: { status: "error", message }, updated: undefined });
    }
  }
  return runs;
}

/** One line about a replay's outcome. */
export function describeRun(run: ReplayRun): string {
  const { outcome } = run;
  switch (outcome.status) {
    case "passed":
      return `ok       ${run.path}`;
    case "unhashed":
      return `no hash  ${run.path}: run fennec test --update to compute its hashes`;
    case "error":
      return `error    ${run.path}: the game stopped: ${outcome.message}`;
    case "failed": {
      const { divergedAt } = outcome;
      const end = divergedAt === run.updated?.ticks;
      return `FAIL     ${run.path}: the state differs after ${divergedAt} ticks (${Number((divergedAt / TICK_RATE).toFixed(2))} s)${end ? ", the last checked" : ""}`;
    }
  }
}

/** The compiled event sheet of a scene, or undefined when it has none. */
async function loadSheet(
  project: Project,
  sceneId: string,
): Promise<EventSystemFactory | undefined> {
  const javascript = compileScene(project, sceneId);
  if (javascript === undefined) return undefined;
  // The module imports nothing, so it loads from its text.
  const module = (await import(`data:text/javascript,${encodeURIComponent(javascript)}`)) as {
    readonly createEventSystem: EventSystemFactory;
  };
  return module.createEventSystem;
}

function withEvents(events: EventSystemFactory | undefined): { events?: EventSystemFactory } {
  return events === undefined ? {} : { events };
}
