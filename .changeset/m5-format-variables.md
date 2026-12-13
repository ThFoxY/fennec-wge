---
"@fennec-wge/format": minor
---

Add variables to the project format: a required `variables` map (name → first value, a number, a string or a boolean) in `fennec.json`, each `scene.json` and each object file, and a required `followsCamera` flag on each layer of a scene. A layer at `false` stays on the screen, as a HUD. Format version 1 changes in place, since no release has used it.
