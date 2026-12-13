---
"@fennec-wge/compiler": minor
---

Compile `or` lines, `for each` loops and event functions in event sheets. An `or` line gives another test for the `when` line above, and the group picks the instances any test held for. `for each Object` runs an event once per picked instance. `function name(p: type): type` declares a function with typed parameters, `return` and recursion up to 64 calls deep; `do name(…)` calls it, and a function that gives a value works in expressions. `compileEventSheet` and `checkEventSheet` take the project's shared functions (`functions.events`).
