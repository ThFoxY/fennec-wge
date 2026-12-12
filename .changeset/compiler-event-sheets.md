---
"@fennec-wge/compiler": minor
---

Compile event sheets. `parseEventSheet` reads the event syntax (events, `when` conditions with `not`, `do` actions, sub-events, comments, disabled events, literal values) into a syntax tree with line and column positions. `formatEventSheet` and `addEventIds` write its canonical form. `compileEventSheet` checks every object, condition, action and argument against the project and the plugins, then generates a readable TypeScript module exporting `createEventSystem`. `createEventsCheck` gives `loadProject` its event sheet check.
