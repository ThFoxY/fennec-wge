/**
 * Record and replay (docs/adr/0064, docs/adr/0065): a replay is a game's seed, scene and
 * input events per tick, with the state hashes it reached. Replaying the events gives the
 * same hashes, unless the game changed.
 */
import type { Game } from "./game.ts";
import { checkInputEvent, type InputEvent } from "./input.ts";

/** A replay keeps the state hash after every this many ticks. */
export const REPLAY_CHECKPOINT_TICKS = 60;

/** The input events of one tick, counted from 0. */
export interface ReplayInput {
  readonly tick: number;
  readonly events: readonly InputEvent[];
}

/** A recorded session, as a replay file holds it. */
export interface Replay {
  readonly seed: number;
  readonly sceneId: string;
  /** How many ticks it runs. */
  readonly ticks: number;
  /** The ticks that have input events, in order. */
  readonly inputs: readonly ReplayInput[];
  /** The state hash after every `REPLAY_CHECKPOINT_TICKS`th tick, before the last tick. */
  readonly checkpoints: readonly string[];
  /** The state hash after the last tick; null when not computed yet. */
  readonly hash: string | null;
}

/** Records a game from its first tick: give it each tick's events after the tick runs. */
export class ReplayRecorder {
  private readonly inputs: ReplayInput[] = [];
  private readonly checkpoints: string[] = [];
  private readonly game: Game;
  private readonly start: { readonly seed: number; readonly sceneId: string };
  private recorded = 0;

  constructor(game: Game, start: { readonly seed: number; readonly sceneId: string }) {
    this.game = game;
    this.start = start;
    if (game.tick !== 0) {
      throw new Error(`A replay records a game from its first tick; this one is at ${game.tick}`);
    }
  }

  /** Records the events the game's last tick received: call it once after each step. */
  record(events: readonly InputEvent[]): void {
    const tick = this.game.tick - 1;
    if (tick !== this.recorded) {
      throw new Error(
        `The recorder got tick ${tick} after tick ${this.recorded - 1}: record each tick once, right after its step`,
      );
    }
    this.recorded += 1;
    if (events.length > 0) this.inputs.push({ tick, events: [...events] });
    if (this.game.tick % REPLAY_CHECKPOINT_TICKS === 0) this.checkpoints.push(this.game.hash());
  }

  /** The replay of the ticks run so far, at least one. */
  finish(): Replay {
    const ticks = this.game.tick;
    if (ticks < 1) throw new Error("A replay needs at least one tick: step the game first");
    return {
      ...this.start,
      ticks,
      inputs: [...this.inputs],
      // A checkpoint after the last tick would repeat the final hash.
      checkpoints: this.checkpoints.slice(0, Math.floor((ticks - 1) / REPLAY_CHECKPOINT_TICKS)),
      hash: this.game.hash(),
    };
  }
}

/** What replaying gives. */
export interface ReplayResult {
  /** The replay as this game ran it, with the hashes it reached. */
  readonly replay: Replay;
  /**
   * The first tick after which the state differs from the replay's hashes: a checkpoint's
   * tick, or the last tick. Undefined when every hash matches, or when the replay has none.
   */
  readonly divergedAt: number | undefined;
}

/**
 * Runs a replay's events on a new game, made with the replay's seed and scene, and
 * compares the hashes it reaches with the replay's.
 */
export function runReplay(game: Game, replay: Replay): ReplayResult {
  const inputs = new Map<number, readonly InputEvent[]>();
  for (const input of replay.inputs) {
    if (!Number.isSafeInteger(input.tick) || input.tick < 0 || input.tick >= replay.ticks) {
      throw new RangeError(
        `The replay gives inputs for tick ${input.tick}, but it runs ticks 0 to ${replay.ticks - 1}`,
      );
    }
    for (const event of input.events) checkInputEvent(event);
    inputs.set(input.tick, input.events);
  }
  const recorder = new ReplayRecorder(game, { seed: replay.seed, sceneId: replay.sceneId });
  for (let tick = 0; tick < replay.ticks; tick++) {
    const events = inputs.get(tick) ?? [];
    game.step(events);
    recorder.record(events);
  }
  const result = recorder.finish();
  return { replay: result, divergedAt: divergence(replay, result) };
}

function divergence(expected: Replay, actual: Replay): number | undefined {
  if (expected.hash === null) return undefined;
  const index = actual.checkpoints.findIndex((hash, at) => hash !== expected.checkpoints[at]);
  if (index >= 0) return (index + 1) * REPLAY_CHECKPOINT_TICKS;
  return actual.hash === expected.hash ? undefined : actual.ticks;
}
