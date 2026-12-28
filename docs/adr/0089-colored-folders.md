# ADR-0089: Store a folder in its own file when it has a color or is empty

- Status: Proposed
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

Objects carry the path of their folder ([ADR-0036](0036-project-layout-and-file-naming.md)), so a
folder exists only while an object is in it. Users want to create folders first, and give them a
color. A kit also creates folders ([ADR-0088](0088-scene-styles.md)).

## Decision

- **Folders only sort.** They have a name and a color, no icon and no setting, and the game never
  sees them.
- **`folders/<slugs>.folder.json`** holds `{ "color": "#a7b7e0", "path": "Enemies/Flying" }`, here in
  `folders/enemies/flying.folder.json`. It exists when the folder has a color or is empty.
  Otherwise the paths in the objects are enough.
- **Renaming a folder** changes the path in its objects and in the folders inside it, as one edit.
- **Two ways to delete:** with its content, after a question that lists it, or alone, when its
  content goes to the folder above. Objects that events use still cannot be removed
  ([ADR-0073](0073-rename-objects-in-event-sheets.md)): the question names them.
- **Images, scenes and replays** have their own sections in the tree, which are not folders.

Rejected alternatives:

- A map of folders in `fennec.json`: a shared list that conflicts.
- Folders with icons and settings: they would suggest an effect on the game.
- An empty folder on the disk: Git does not keep it.

## Consequences

- `fennec check` gains problems for two files with the same path, and for a file whose name does
  not match its path.
- Git has one more small file for each folder with a color.
