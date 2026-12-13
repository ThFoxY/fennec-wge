---
"@fennec-wge/format": minor
---

Add `functions.events` at the project's root: functions every scene may call. `classifyPath` gives it the kind `functions`, `loadProject` checks it once through `checkEvents` (with no scene) and keeps it in `Project.functions`, and `saveProject` writes it. `SHARED_FUNCTIONS_PATH` names it.
