---
"@fennec-wge/runtime": minor
---

Keep game, scene and instance variables in a `Variables` component, part of the state hash. Object types and providers can declare `values` for event sheets, and parameters can take an `object`. Add the `Label` component for text, `layersFollowCamera` on `Scene`, `gameVariablesEntity`, and `World.destroyedCount`. An instance destroyed during a tick leaves every picking at once.
