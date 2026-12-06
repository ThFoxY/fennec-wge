---
paths:
  - "packages/format/**"
  - "packages/cli/**"
  - "examples/**"
---

# Project file format

A Fennec game project is a folder of text files designed so that two people editing
different things never conflict ([ADR-0008](../../docs/adr/0008-merge-friendly-text-format.md)).
ADRs 0036 to 0040 set the details; the reference is
[docs/reference/project-format.md](../../docs/reference/project-format.md).

## Merge-safety rules

1. **Stable IDs.** Every entity gets a unique, random ID at creation. References always use
   IDs, never array positions.
2. **One file per entity.** Two people editing two objects touch two different files.
3. **One line per instance.** `instances.jsonl` holds one instance per line, sorted by ID.
   Moving different instances changes different lines.
4. **No central index.** Each file stores its own folder path in the resource tree. Adding
   a resource never touches a shared list.
5. **Deterministic output.** Sorted keys, fixed indentation, LF line endings, final newline,
   canonical numbers. Saving twice gives identical bytes.
6. **No noise.** No timestamps, window positions or selection state in tracked files.
   Editor state lives in `.fennec/`, which is never committed.
7. **Versioned format.** `fennec.json` carries a format version. Older projects are migrated
   automatically, and every migration has tests.
8. **Validation everywhere.** `fennec check` validates a project in the editor, in a
   pre-commit hook and in CI.
9. **Binary assets** stay as files. Git LFS is recommended for large ones, never required.
   Each image has a settings file beside it (`hero.png.json`): plain image or grid, and
   filtering ([ADR-0048](../../docs/adr/0048-image-settings-files.md)).
10. **Merge driver** (v0.2) resolves the rare structural conflicts.

## Rules for code that reads or writes project files

- Write only through the serializer in `@fennec-wge/format`. Never `JSON.stringify` a
  project file directly.
- Read through `loadProject`: parse, migrate, validate, check, then use. Never trust a file
  that has not been through it.
- From v0.1.0, a format change bumps the format version and adds a migration with tests, in
  the same pull request, plus an ADR when the change is structural.
- Round-trip tests are mandatory: load then save a fixture project, compare bytes. Fixture
  projects live in `packages/test-utils/fixtures/projects/` (`readFixtureProject`).
- Before v0.1.0, format version 1 is a draft: a format change updates the fixtures instead
  of adding a migration ([ADR-0039](../../docs/adr/0039-format-versioning-and-migrations.md)).
- A new problem code is added to `PROBLEM_CODES` and to the table in
  `docs/reference/cli.md`; a test checks that they match.
- Never depend on the OS: always write LF, always use `/` in stored paths.
