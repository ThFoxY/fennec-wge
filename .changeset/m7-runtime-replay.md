---
"@fennec-wge/runtime": minor
---

Add record and replay: `ReplayRecorder` records a game's inputs and state hashes, and `runReplay` plays a replay and tells the first tick after which the state differs. The browser host gains `onStep`, to record, and `inputs`, to play a replay instead of the keyboard.
