# ADR-0036: Store a project as one file per entity, named after the entity

- Status: Accepted
- Date: 2026-12-05
- Deciders: @ThFoxY

## Context

A game project must merge cleanly when two people edit different things
([ADR-0008](0008-merge-friendly-text-format.md)). The project brief proposes a folder layout.
Files must be readable in Git diffs and pull requests. The editor runs in the browser
([ADR-0025](0025-browser-support.md)), where there is no Node.js file system.

## Decision

A project is a folder with this layout:

```
fennec.json                        manifest: format version, name, settings, start scene
objects/<slug>.object.json         one file per object definition
scenes/<slug>/scene.json           scene settings and layers
scenes/<slug>/instances.jsonl      the scene's instances, one per line
scenes/<slug>/<slug>.events        event sheet (contents defined in M4)
assets/                            binary assets, kept as files
.gitignore, .gitattributes         a block generated and kept up to date by Fennec
.fennec/                           local cache and editor state, never committed
```

- **File names come from display names.** `<slug>` is the entity's name in lower-case
  kebab-case: `PlayerShip` → `player-ship`, `Level 1` → `level-1`. Two objects, or two
  scenes, whose names give the same slug are an error. Slugs use ASCII letters and digits
  only (accents are dropped: `Épée` → `epee`), so a name needs at least one Latin letter or
  digit. Names whose slug Windows reserves (`con`, `aux`, `nul`, `prn`, `com1`…) are refused.
  File and folder names are case-sensitive on every OS, so a project checks the same
  everywhere. References between files always use IDs ([ADR-0037](0037-id-format.md)), never
  names or paths.
- **No central index.** The folder an entity shows in, in the editor's resource tree, is a
  `folder` field inside its own file (`"enemies/flying"`; `""` for the root). Adding an
  entity never edits a shared list.
- **Generated Git files.** Fennec owns a marked block in `.gitignore` (ignores `.fennec/`)
  and `.gitattributes` (LF for project files, binary for assets). Lines outside the block
  belong to the user.
- **No file system in `@fennec-wge/format`.** The package reads and writes a map of relative
  paths (always `/`) to text. The CLI, the editor and the desktop app do the disk access.

Rejected: IDs in file names (no collision, but unreadable in Git); name plus short ID
(`player.k3f9.object.json`, heavier and repeats the ID).

## Consequences

- Renaming an entity renames its file; Git detects the rename. `fennec format` moves a file
  whose name no longer matches.
- Two branches that each create an object with the same name conflict on the file path,
  and `fennec check` reports it after the merge.
- The same `@fennec-wge/format` code runs in Node.js and in the browser.
