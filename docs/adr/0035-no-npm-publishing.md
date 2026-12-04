# ADR-0035: Do not publish packages to npm

- Status: Accepted
- Date: 2026-12-04
- Deciders: @ThFoxY
- Answers: open question Q8 in ROADMAP.md

## Context

Fennec is delivered as an editor, a command-line tool and exported games. The
`@fennec-wge/*` packages ([ADR-0024](0024-npm-scope.md)) are its building blocks. Publishing
them to npm would make every exported API a public contract with semantic-versioning
promises, and add release work, before anyone outside the project needs them.

## Decision

The `@fennec-wge/*` packages are not published to npm. They stay `"private": true` and are
used only inside this repository and in Fennec's own builds. Changesets still versions them
and writes their changelogs, but creates no npm tags.

## Consequences

- Releases ship through GitHub releases only (web build, desktop players from M12).
- Internal APIs can change without npm deprecation cycles; the plugin API stays versioned
  as the brief requires.
- The `@fennec-wge` scope name is kept for package names. Publishing later needs a new ADR
  that supersedes this one.
