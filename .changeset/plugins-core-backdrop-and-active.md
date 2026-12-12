---
"@fennec-wge/plugins-core": minor
---

Add the first built-in objects: Backdrop (`fennec.backdrop`), a still picture, and Active (`fennec.active`), an animated sprite with named animations whose frames may mix sheet cells and single images, at frames per second independent of the tick rate. Animations run in game logic, so they replay; `playAnimation` changes them. `CORE_OBJECT_TYPES` lists the built-in types. The package depends only on `@fennec-wge/runtime`.
