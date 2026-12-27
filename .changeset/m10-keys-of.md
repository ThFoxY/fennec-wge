---
"@fennec-wge/runtime": minor
"@fennec-wge/plugins-core": minor
---

`ParameterInfo` gains the optional `keysOf`: the property of an object whose keys a string parameter accepts. `playAnimation` and `animationIs` use it, so the compiler reports the name of an animation that the object does not have.
