---
"@fennec-wge/format": minor
---

Projects gain a `replays/` folder: each `<name>.replay.json` holds a recorded session (seed, scene, ticks, input events per tick, checkpoint hashes and final hash), loaded into `project.replays`, checked and saved in canonical form.
