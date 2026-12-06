# ADR-0040: Provide fennec check and fennec format, with stable exit codes

- Status: Accepted
- Date: 2026-12-05
- Deciders: @ThFoxY

## Context

`fennec check` validates a project in the editor, in a pre-commit hook and in CI
([ADR-0008](0008-merge-friendly-text-format.md)). Scripts need stable exit codes, and people
need to find each error quickly. M1's acceptance test also needs a way to load then save a
project from the command line.

## Decision

The CLI has two commands in M1, with no dependency beyond Node.js:

- `fennec check [dir]` reports problems and changes nothing.
- `fennec format [dir]` loads the project, then saves it in canonical form: it rewrites
  non-canonical files, moves files whose name no longer matches, upgrades an older format
  and updates the generated Git blocks. It writes nothing if the project has a problem it
  cannot fix.

Each problem is printed on one line: `path:line:column  severity  code  message`. Paths are
relative to the project and use `/`. Codes are stable kebab-case words (`json-syntax`,
`duplicate-id`, `broken-reference`, `not-canonical`…), listed in the CLI reference.

| Exit code | Meaning                                                                   |
| --------- | ------------------------------------------------------------------------- |
| 0         | No errors (warnings may be printed)                                       |
| 1         | The project has at least one error                                        |
| 2         | Usage error, or the folder cannot be read or written, or is not a project |
| 3         | Internal error: a bug in Fennec, to report                                |

A project folder is untrusted input. The CLI never follows a symbolic link or junction,
reads only as deep as the format allows, caps the number of entries, the size of files and
the number of problems it keeps, and escapes control characters in what it prints. `fennec format` applies its changes all
or nothing: it prepares them in `.fennec/`, and undoes the steps done if one fails.

Rejected: a single `check --fix` command (fixing must stay explicit and separate in CI);
`fennec new` (out of M1's scope).

## Consequences

- CI and hooks run `fennec check`; a contributor runs `fennec format` after a hand edit or
  a merge.
- New problem codes may be added; existing codes keep their meaning.
