---
"@fennec-wge/format": minor
---

Add the project format, version 1 (draft until v0.1.0): Valibot schemas for `fennec.json`, objects, scenes and instances; a strict JSON parser that reports the line and column of every error and rejects duplicated keys; a canonical serializer (same project, same bytes on every OS); random 12-character IDs; a migration framework; and `loadProject`, `saveProject` and `formatProject`.
