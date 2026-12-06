import { describe, expect, it } from "vitest";
import { Random } from "./random.ts";

function draws(random: Random, count: number): number[] {
  return Array.from({ length: count }, () => random.nextUint32());
}

describe("Random", () => {
  it("gives the reference xoshiro128** outputs for the state 1, 2, 3, 4", () => {
    const random = Random.fromState([1, 2, 3, 4]);
    expect(draws(random, 10)).toEqual([
      11520, 0, 5927040, 70819200, 2031721883, 1637235492, 1287239034, 3734860849, 3729100597,
      4258142804,
    ]);
  });

  it.each([
    [0, [2462723854, 1020716019, 454327756, 1275600319], [3809008728, 1133695204, 53579671]],
    [42, [939911724, 3948730756, 321366731, 3317318717], [2837322924, 544945897, 479756282]],
    [
      4294967295,
      [920564995, 4230986166, 697614773, 1778835764],
      [835879718, 1921286648, 2356205009],
    ],
  ])("seeds %i through SplitMix32", (seed, state, outputs) => {
    const random = new Random(seed);
    expect(random.getState()).toEqual(state);
    expect(draws(random, 3)).toEqual(outputs);
  });

  it("gives the same numbers for the same seed, and others for another seed", () => {
    expect(draws(new Random(7), 100)).toEqual(draws(new Random(7), 100));
    expect(draws(new Random(7), 100)).not.toEqual(draws(new Random(8), 100));
  });

  it("continues from a saved state", () => {
    const random = new Random(123);
    draws(random, 5);
    const copy = Random.fromState(random.getState());
    expect(draws(copy, 20)).toEqual(draws(random, 20));
  });

  it.each([-1, 1.5, 2 ** 32, Number.NaN])("refuses the seed %d", (seed) => {
    expect(() => new Random(seed)).toThrow(RangeError);
  });

  it("refuses an invalid state", () => {
    expect(() => Random.fromState([0, 0, 0, 0])).toThrow(/not all zero/);
    expect(() => Random.fromState([1, 2, 3, -4])).toThrow(RangeError);
    expect(() =>
      Random.fromState([1, 2, 3] as unknown as [number, number, number, number]),
    ).toThrow(RangeError);
  });

  it("draws floats from 0 to 1, 1 excluded", () => {
    expect(Random.fromState([1, 2, 3, 4]).nextFloat()).toBe(11520 / 2 ** 32);
    const random = new Random(1);
    for (let index = 0; index < 1000; index++) {
      const value = random.nextFloat();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("draws integers within the bounds, both included", () => {
    const random = new Random(5);
    const seen = new Set<number>();
    for (let index = 0; index < 1000; index++) seen.add(random.nextInt(-2, 2));
    expect([...seen].sort((a, b) => a - b)).toEqual([-2, -1, 0, 1, 2]);
    expect(random.nextInt(9, 9)).toBe(9);
  });

  it("draws again rather than favor small values", () => {
    // With seed 0 the first draw, 3809008728, is past the last whole multiple of the count
    // (3 × 2^30), so it is rejected and the second draw is used.
    expect(new Random(0).nextInt(0, 3 * 2 ** 30 - 1)).toBe(1133695204);
  });

  it("spreads integers evenly", () => {
    const random = new Random(99);
    const counts = [0, 0, 0, 0, 0, 0];
    for (let index = 0; index < 60_000; index++) {
      const face = random.nextInt(0, 5);
      counts[face] = (counts[face] ?? 0) + 1;
    }
    for (const count of counts) expect(Math.abs(count - 10_000)).toBeLessThan(400);
  });

  it("covers a full 32-bit range", () => {
    expect(new Random(0).nextInt(0, 2 ** 32 - 1)).toBe(3809008728);
  });

  it.each([
    [1, 0],
    [0.5, 1],
    [0, 2 ** 32],
    [0, Number.POSITIVE_INFINITY],
  ])("refuses to draw from %d to %d", (min, max) => {
    expect(() => new Random(0).nextInt(min, max)).toThrow(RangeError);
  });
});
