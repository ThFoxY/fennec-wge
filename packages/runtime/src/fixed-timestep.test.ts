import { describe, expect, it } from "vitest";
import { FixedTimestep, MAX_TICKS_PER_FRAME } from "./fixed-timestep.ts";

describe("FixedTimestep", () => {
  it("runs one tick per sixtieth of a second, on any screen", () => {
    for (const frameRate of [30, 60, 120, 144]) {
      const timestep = new FixedTimestep();
      let ticks = 0;
      for (let frame = 0; frame < frameRate * 10; frame++)
        ticks += timestep.advance(1000 / frameRate);
      expect(ticks, `${frameRate} frames per second`).toBe(600);
    }
  });

  it("keeps the fraction of a tick for the next frame, and gives it as alpha", () => {
    const timestep = new FixedTimestep();
    expect(timestep.advance(10)).toBe(0);
    expect(timestep.alpha).toBeCloseTo(0.6);
    expect(timestep.advance(10)).toBe(1);
    expect(timestep.alpha).toBeCloseTo(0.2);
  });

  it("runs at most MAX_TICKS_PER_FRAME ticks, then drops the rest", () => {
    const timestep = new FixedTimestep();
    expect(MAX_TICKS_PER_FRAME).toBe(5);
    expect(timestep.advance(1000)).toBe(5);
    expect(timestep.alpha).toBeCloseTo(0);
    expect(timestep.advance(1000 / 60)).toBe(1);
  });

  it.each([-5, Number.NaN, Number.POSITIVE_INFINITY])("counts %d milliseconds as none", (time) => {
    const timestep = new FixedTimestep();
    timestep.advance(8);
    expect(timestep.advance(time)).toBe(0);
    expect(timestep.alpha).toBeCloseTo(0.48);
  });

  it("forgets the pending time on reset", () => {
    const timestep = new FixedTimestep();
    timestep.advance(16);
    timestep.reset();
    expect(timestep.alpha).toBe(0);
    expect(timestep.advance(16)).toBe(0);
  });
});
