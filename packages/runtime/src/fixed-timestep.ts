/**
 * Turns real elapsed time into a number of ticks to run (docs/adr/0041). It never reads
 * the clock: the host gives it the time elapsed since the previous frame.
 */
import { TICK_RATE } from "./game.ts";

/** At most this many ticks run in one frame; past that, the game slows down. */
export const MAX_TICKS_PER_FRAME = 5;

/** Below this, a fraction of a tick counts as a whole one, so rounding never loses a tick. */
const EPSILON = 1e-9;

/** An accumulator of real time, counted in ticks. */
export class FixedTimestep {
  /** Time not yet run, in ticks. */
  private pending = 0;

  /**
   * Adds the real time elapsed since the previous frame, in milliseconds, and returns how
   * many ticks to run now, at most `MAX_TICKS_PER_FRAME`. Past that, the extra whole ticks
   * are dropped. A negative or invalid time counts as none.
   */
  advance(elapsedMilliseconds: number): number {
    if (elapsedMilliseconds > 0 && Number.isFinite(elapsedMilliseconds)) {
      this.pending += (elapsedMilliseconds * TICK_RATE) / 1000;
    }
    const due = Math.floor(this.pending + EPSILON);
    const ticks = Math.min(due, MAX_TICKS_PER_FRAME);
    this.pending = Math.max(0, this.pending - due);
    return ticks;
  }

  /**
   * How far the game is between its last tick and the next, from 0 to 1, for the renderer
   * to draw between the last two states.
   */
  get alpha(): number {
    return Math.min(this.pending, 1);
  }

  /** Forgets the time not yet run, after a pause. */
  reset(): void {
    this.pending = 0;
  }
}
