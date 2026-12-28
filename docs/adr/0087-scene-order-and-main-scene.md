# ADR-0087: Order scenes, and start the game with the first one

- Status: Accepted
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

Scenes have no order, and `startSceneId` in `fennec.json` names the first one. Users think of scenes
as a numbered list that starts at 1. A list of scenes in one file would conflict in Git each time
two people add one ([ADR-0036](0036-project-layout-and-file-naming.md)).
[ADR-0073](0073-rename-objects-in-event-sheets.md) refuses to remove the scene the game starts
with.

## Decision

- **`order` in `scene.json`**, a number. Scenes are sorted by it, then by ID. The editor shows them
  numbered from 1; the number shown is not stored.
- **Moving a scene** changes its `order` only, to a value between its neighbors. When no number is
  left between them, all scenes are renumbered.
- **The main scene is the first one.** `startSceneId` goes away.
- **After a move**, a message says that the order changes how the game runs, and offers "Undo".
- **Removing the main scene** makes the next one the main scene, and the question says which.
- **Removing the last scene** is allowed, with its own warning. A project without a scene is valid,
  with a warning; it cannot be played or exported.
- Scenes used by a replay stay protected, as in ADR-0073.
- **Scenes are one flat list.** Their `folder` field, which no screen shows, goes away: folders
  sort objects ([ADR-0089](0089-colored-folders.md)).

Rejected alternatives:

- A list of IDs in `fennec.json`: a conflict each time two people add a scene.
- Keeping `startSceneId` beside the order: "first" and "main" could disagree.

## Consequences

- Two people who each move a scene get no conflict, but may get an order that neither chose.
- Everything that reads `startSceneId` changes: format, runtime, compiler tests, editor, fixtures.
- This changes two rules of ADR-0073: the main scene can be removed, and a project may have none.
