# ADR-0039: Version the project format with an integer and step-by-step migrations

- Status: Proposed
- Date: 2026-12-05
- Deciders: @ThFoxY

## Context

The format will change. Older projects must open in newer Fennec versions, and every
migration must be tested ([ADR-0008](0008-merge-friendly-text-format.md)). Before v0.1.0 no
user has a Fennec project, and later milestones (M3, M5) will add fields.

## Decision

- `fennec.json` has `formatVersion`, a positive integer. The current version is `1`.
- A migration upgrades the parsed files of a project from version `n` to `n + 1`. It works
  on plain JSON values, before schema validation, because an old project does not match the
  current schemas. Loading applies every migration in order, then validates.
- A project with a newer format than the running Fennec is refused, with a message that
  names both versions. It is never downgraded.
- **Version 1 is a draft until v0.1.0.** Until then it may change without a new version or
  a migration; the fixtures are updated instead. The migration framework is built and
  tested in M1 with test migrations. From v0.1.0, every format change adds a version and a
  migration with tests, in the same pull request.

Rejected: semantic version strings (a format has no "compatible" changes worth the
complexity); freezing version 1 in M1 (several versions before the first release, with no
user to migrate).

## Consequences

- `fennec check` warns when a project uses an older format; `fennec format` upgrades it.
- Each migration ships with a fixture of the old version and a test of the result.
