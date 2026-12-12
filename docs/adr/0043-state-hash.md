# ADR-0043: Hash game state with SHA-256 over a canonical encoding

- Status: Accepted
- Date: 2026-12-06
- Deciders: @ThFoxY

## Context

M2 checks determinism, and M7 golden replays check gameplay, by comparing a hash of the
game state ([ADR-0009](0009-deterministic-runtime-with-replay.md)). The hash must be the
same for equal states, whatever the order in which object keys were added, and must run
synchronously inside the runtime, in browsers and in Node.js. `JSON.stringify` depends on
key order, writes `-0` as `0` and `NaN` as `null`. Web Crypto's digest is asynchronous.

## Decision

- **Canonical encoding.** The state is written as bytes, each value with a type tag:
  `null`, `false`, `true`, numbers as their 8 IEEE 754 bytes (big-endian), strings as their
  byte length then their UTF-8 bytes, arrays as their length then items, objects as their
  key count then keys sorted by UTF-16 code unit order, each followed by its value. Every
  `NaN` is written with one fixed bit pattern, since engines may differ in the others.
  `-0` and `0` stay different, as they can behave differently. A lone surrogate, which
  UTF-8 cannot hold, keeps its own 3-byte form (WTF-8), so no two strings encode alike.
  Any other value is an error: `undefined`, functions, class instances, getters and
  setters (reading them runs code), and symbol keys.
- **Hashed state.** An encoding version, the tick count, the random generator's state, the
  next entity number, every entity in creation order with its components (by name), and
  the keys held down.
- **Algorithm: SHA-256**, written in TypeScript in the runtime, about a hundred lines with
  no dependency. The hash is shown as 64 lowercase hexadecimal digits.

Rejected alternatives:

- A 32-bit hash such as FNV-1a or xxHash32: smaller and faster, but collisions become
  likely once many states are compared, and a collision hides a regression.
- Web Crypto or `node:crypto`: asynchronous in browsers, or Node.js only.

## Consequences

- Two runs with the same seed and inputs give the same hash; any difference in state
  changes it.
- Tests check the SHA-256 code against the published test vectors and against
  `node:crypto`.
- Hashing reads the whole state: it is meant for checks (end of a replay, every few
  ticks), not for every tick of a large game.
- Changing the encoding changes every hash: it bumps the encoding version and the golden
  replays from M7.
