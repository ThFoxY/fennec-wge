# ADR-0094: Keep preferences on the device, and scene aids in `.fennec/`

- Status: Accepted
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

Preferences (theme, size, shortcuts, automatic save) and scene aids (grid, guides, rulers, folded
sections) are not part of the game. DESIGN.md asks that no editor state enters tracked files.

## Decision

- **Preferences belong to the user.** They are stored on the device: the browser's storage, or the
  data folder of the desktop app. They hold for every project.
- **The grid, the guides and the zoom of a scene**, and what is folded, are in `.fennec/`, which Git
  ignores ([ADR-0036](0036-project-layout-and-file-naming.md)), by scene ID. A new scene starts with
  the grid of the preferences.
- **Settings of the project** (resolution, window, variables…) are in `fennec.json`, shared by the
  team.
- **The rule to choose:** would a teammate be bothered to receive it? Then it is not in the
  project.
- **A damaged or unknown preference** is ignored, and its default used: it never stops the
  editor.

Rejected alternatives:

- The grid in `scene.json`: each change of the grid would be a change of the scene in Git.
- Preferences synchronized between devices: it needs accounts.

## Consequences

- Guides are not shared with the team, and a project saved as a zip loses them, since `.fennec/` is
  not in it.
- Files of `.fennec/` are read as untrusted text, like any other file of a project.
