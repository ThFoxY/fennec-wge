---
"@fennec-wge/compiler": minor
---

Compile variables and expressions in event sheets: `game.x`, `scene.x` and `Object.x` variables, plugin values such as `Fennec.x()`, arithmetic, string joining, `str`, `floor`, `round`, `abs`, `min`, `max` and `random`, comparisons in `when`, and `=`, `+=` and `-=` in `do`. Every expression is type-checked and mistakes are reported at their line and column. `compileEventSheet` takes `gameVariables` and `sceneVariables`.
