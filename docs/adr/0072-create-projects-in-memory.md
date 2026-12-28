# ADR-0072: Create a project in memory, and write it when the user saves

- Status: Proposed, changed in part by [ADR-0084](0084-create-projects-in-their-own-folder.md)
- Date: 2026-12-27
- Deciders: @ThFoxY (maintainer)

## Context

The editor opened existing projects only (question Q15 of ROADMAP.md).
A game made from nothing needs a project, scenes and objects. The user picks where the project
goes in a system window, where a wrong folder is easy to pick, and that folder may hold files
that are not Fennec's. Browsers that cannot open a folder save zip files
([ADR-0067](0067-project-storage-per-platform.md)).

## Decision

- **Nothing is written before the first save.** A new project is an open project whose files
  are not saved yet, as after an edit ([ADR-0066](0066-editor-state-is-the-project-text.md)).
  The first save writes every file, with the checks of any other save.
- **The folder picked is the project folder.** It may hold images in `assets/`, which join the
  project, `.gitignore` and `.gitattributes`, whose lines are kept, and any file Fennec does
  not read. Any other project file, such as `fennec.json` or a scene, is refused: creating a
  project never replaces one.
- **Without folders**, the project is a new zip, with its files in a folder.
- **One serializer.** `saveProject` of `@fennec-wge/format` gives the text of new files, so
  they are in canonical form, and refuses two scenes or two objects with the same file name.
- **A project starts with one scene**, `Level 1`, of the size of the game's screen: the format
  needs a start scene. A scene starts with one layer, `Main`.
- **An object is made from an image.** The user picks a cell of its grid, a name, and a type:
  Backdrop, or Active with one animation, `idle`, of one frame.

Rejected alternatives:

- Writing the files at once: a folder picked by mistake would be filled before the user sees it.
- Making a folder inside the one picked: a Git repository made first, as on GitHub, could not be
  the project folder.
- Templates with objects and events: they need the event editor (M10) to be understood.

## Consequences

- Closing the editor before the first save loses the project; the editor asks first.
- Creating a scene or an object is an edit that can be undone. Creating a project is not.
- Animations of several frames, behaviors, the variables of an object, and Text and Counter
  objects are still written in the project's files (question Q16).
