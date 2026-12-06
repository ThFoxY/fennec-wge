---
"@fennec-wge/runtime": minor
---

Add the deterministic game loop: 60 ticks per second, entities and components queried in creation order, systems run in a declared order, a seeded random generator (xoshiro128**), keyboard input by key position or by character, a SHA-256 state hash, a headless mode (`runHeadless`) and a browser host (`startBrowserHost`). The same seed and inputs always give the same state hash.
