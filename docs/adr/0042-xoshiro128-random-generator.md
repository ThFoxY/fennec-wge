# ADR-0042: Draw random numbers with xoshiro128\*\* from a 32-bit seed

- Status: Proposed
- Date: 2026-12-06
- Deciders: @ThFoxY

## Context

Every random draw in game logic must come from one seeded generator, so a replay draws the
same numbers ([ADR-0009](0009-deterministic-runtime-with-replay.md)). `Math.random` cannot
be seeded. The generator runs in browsers and Node.js, where 64-bit integer arithmetic
means `BigInt`, which is slow. Its state must be small, so it can be saved, restored and
hashed with the game.

## Decision

- **Algorithm: xoshiro128\*\*** (Blackman and Vigna, 2018). It uses only 32-bit
  operations (`Math.imul`, shifts, rotations), passes the standard statistical tests, has a
  period of 2^128 − 1, and its state is four 32-bit integers.
- **Seed: one unsigned 32-bit integer.** The four state words are the first four outputs of
  SplitMix32 started from the seed (a Weyl sequence with step `0x9e3779b9`, mixed by the
  MurmurHash3 finalizer). That finalizer is a bijection, so the four words differ and are
  never all zero, the one state xoshiro cannot leave.
- **Draws:** a 32-bit integer; a float in [0, 1) as that integer divided by 2^32; an
  integer in a range, without bias, by rejection sampling.
- **One generator per game**, part of the game state: its four words are hashed with the
  state and can be saved and restored.

Rejected alternatives:

- Mulberry32 and other one-word generators: a period of 2^32 or less, and known
  statistical weaknesses.
- PCG32: needs 64-bit multiplication, so `BigInt` in JavaScript.
- sfc32: as good and as fast, but with fewer published reference values to test against.

## Consequences

- The same seed gives the same numbers on every platform: the generator uses integer
  arithmetic only.
- Tests check the generator against reference values.
- A float drawn this way has 32 bits of randomness, enough for games.
