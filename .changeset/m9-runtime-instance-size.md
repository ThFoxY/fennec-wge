---
"@fennec-wge/runtime": minor
"@fennec-wge/plugins-core": minor
"@fennec-wge/renderer": minor
---

An instance with its own size fills it: a Backdrop repeats its picture, an Active stretches it, and both collide with that size. Object types say how with `resize`; the size is in the new `Size` component, and in `DrawnSprite.size` for render backends. An instance also starts with its own variable values. `SpatialGrid` stays fast with very large rectangles.
