---
"@fennec-wge/format": minor
---

Objects gain a `behaviors` list (`name`, `type`, `properties`), at most one behavior of each type; every object file now has `"behaviors": []`. The `imageHeaders` option of `loadProject` gives each plain image its `width` and `height`, read by the new `readImageSize` (PNG, JPEG, WebP); an image whose size cannot be read is an `unreadable-file` problem.
