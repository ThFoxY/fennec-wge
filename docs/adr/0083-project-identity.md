# ADR-0083: Identify a project by an ID and a fixed slug, and describe it in its manifest

- Status: Accepted
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

`fennec.json` holds a name only. The list of recent projects must recognize a project whose
folder was moved or renamed. A folder and a Git repository need a name that is valid on every OS
and host, while the name of the game should allow any character.

## Decision

`fennec.json` gains:

| Key           | Value                                                                       |
| ------------- | --------------------------------------------------------------------------- |
| `id`          | A Fennec ID ([ADR-0037](0037-id-format.md)), given at creation, never changed |
| `slug`        | Name of the folder and of the repository, never changed by the editor       |
| `author`      | Text, `""` by default                                                       |
| `description` | Text of 160 characters at most, on one line                                 |
| `version`     | Version of the game, such as `0.1.0`                                        |
| `copyright`   | Text, `""` by default                                                       |
| `multiplayer` | `false` by default; adding a multiplayer module sets it to `true`           |

- **`name`** stays the name shown in the editor and in the window of the game. It can change.
- **Slug:** `a` to `z`, `0` to `9` and single hyphens inside, 1 to 64 characters, and none of the
  names Windows reserves. The editor proposes the one it makes from the name.
- **The folder on disk may differ** from the slug: a project cloned or moved elsewhere still opens,
  without a problem reported.

Rejected alternatives:

- The path as identity: it breaks as soon as a folder moves.
- A slug that follows the name: links to the repository and folders of teammates would break.
- A UUID: the format already has its own IDs.

## Consequences

- A copy of a folder has the same ID. When both are in the recent projects, the editor asks
  which one is new, and gives that one a new ID.
- Before v0.1.0, version 1 of the format changes in place: fixtures and the demo are updated
  ([ADR-0039](0039-format-versioning-and-migrations.md)).
- The names of files that people wrote by hand are not touched.
