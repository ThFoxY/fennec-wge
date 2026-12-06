/**
 * The game's seeded random generator: xoshiro128** seeded by SplitMix32 (docs/adr/0042).
 * Integer arithmetic only, so the same seed gives the same numbers on every platform.
 */

/** The generator's state: four unsigned 32-bit integers, never all zero. */
export type RandomState = readonly [number, number, number, number];

const TWO_POW_32 = 4_294_967_296;

/** A seeded random generator. Every random draw in game logic goes through one of these. */
export class Random {
  // Held as signed 32-bit integers, the form JavaScript bitwise operators give.
  private s0 = 0;
  private s1 = 0;
  private s2 = 0;
  private s3 = 0;

  /** Creates a generator from a seed, an integer from 0 to 2^32 − 1. */
  constructor(seed: number) {
    if (!isUint32(seed)) {
      throw new RangeError(`The seed must be an integer from 0 to 4294967295, not ${seed}`);
    }
    // SplitMix32: a Weyl sequence mixed by the MurmurHash3 finalizer, a bijection, so the
    // four words differ and are never all zero.
    let weyl = seed;
    const next = (): number => {
      weyl = (weyl + 0x9e3779b9) | 0;
      let z = weyl;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
      return (z ^ (z >>> 16)) >>> 0;
    };
    this.setState([next(), next(), next(), next()]);
  }

  /** Creates a generator that continues from a saved state. */
  static fromState(state: RandomState): Random {
    const random = new Random(0);
    random.setState(state);
    return random;
  }

  /** The current state, to save, restore or hash. */
  getState(): RandomState {
    return [this.s0 >>> 0, this.s1 >>> 0, this.s2 >>> 0, this.s3 >>> 0];
  }

  /** Draws an integer from 0 to 2^32 − 1. */
  nextUint32(): number {
    const result = Math.imul(rotateLeft(Math.imul(this.s1, 5), 7), 9) >>> 0;
    const shifted = this.s1 << 9;
    this.s2 ^= this.s0;
    this.s3 ^= this.s1;
    this.s1 ^= this.s2;
    this.s0 ^= this.s3;
    this.s2 ^= shifted;
    this.s3 = rotateLeft(this.s3, 11);
    return result;
  }

  /** Draws a number from 0 (included) to 1 (excluded), with 32 bits of randomness. */
  nextFloat(): number {
    return this.nextUint32() / TWO_POW_32;
  }

  /**
   * Draws an integer from `min` to `max`, both included, each equally likely. At most 2^32
   * values may lie between them.
   */
  nextInt(min: number, max: number): number {
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max) {
      throw new RangeError(`Cannot draw an integer from ${min} to ${max}`);
    }
    const count = max - min + 1;
    if (count > TWO_POW_32) {
      throw new RangeError(`Cannot draw from more than 4294967296 integers, from ${min} to ${max}`);
    }
    // Rejection sampling: draws at or above the last whole multiple of count would favor
    // the smallest values, so they are drawn again.
    const limit = TWO_POW_32 - (TWO_POW_32 % count);
    let draw = this.nextUint32();
    while (draw >= limit) draw = this.nextUint32();
    return min + (draw % count);
  }

  private setState(state: RandomState): void {
    if (state.length !== 4 || !state.every(isUint32) || state.every((word) => word === 0)) {
      throw new RangeError("A random state is four integers from 0 to 4294967295, not all zero");
    }
    [this.s0, this.s1, this.s2, this.s3] = state.map((word) => word | 0) as [
      number,
      number,
      number,
      number,
    ];
  }
}

function rotateLeft(value: number, bits: number): number {
  return (value << bits) | (value >>> (32 - bits));
}

function isUint32(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
}
