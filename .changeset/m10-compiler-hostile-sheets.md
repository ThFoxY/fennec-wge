---
"@fennec-wge/compiler": patch
---

Report as mistakes, with their line, some sheets that made the compiler throw: a function whose name is not camelCase, such as `Floor(1)`, and a comment with an unusual line break. A line that starts with `constructor` is no longer read as an action.
