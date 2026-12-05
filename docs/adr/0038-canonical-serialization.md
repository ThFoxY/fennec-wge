# ADR-0038: Serialize project files in one canonical form

- Status: Proposed
- Date: 2026-12-05
- Deciders: @ThFoxY

## Context

Saving an unchanged project must give byte-identical files on every OS, or every save
creates noise in Git ([ADR-0008](0008-merge-friendly-text-format.md)). `JSON.stringify` keeps
insertion order and accepts values JSON cannot represent.

## Decision

`@fennec-wge/format` writes every project file through one serializer:

- **JSON files**: UTF-8 without byte order mark, two-space indentation, LF line endings,
  one final newline. Object keys sorted by UTF-16 code unit order. Array order is kept,
  because it is meaningful (layers are drawn in array order).
- **Numbers**: the shortest form that reads back to the same value (`1`, not `1.0`). `-0`
  is written `0`. `NaN` and infinities are rejected with an error.
- **Strings**: escaped like `JSON.stringify`; non-ASCII characters are kept as is.
- **JSON Lines** (`instances.jsonl`): one compact record per line (no spaces), keys sorted,
  lines sorted by `id`, each line ending with LF. No instances gives an empty file.
- Fields are always written, even when they hold a default value, so a file's shape never
  depends on its values.

Files are read with a strict JSON parser that reports the line and column of each error and
rejects duplicated keys, which a Git merge can produce.

## Consequences

- Load then save gives the same bytes: this is M1's acceptance test and a test in CI.
- `fennec check` reports any file that is not in canonical form, for example after a hand
  edit; `fennec format` rewrites it.
- The runtime creates a scene's initial instances in ID order, which is stable across saves.
