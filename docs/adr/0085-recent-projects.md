# ADR-0085: Remember recent projects on the device, and find them again by ID

- Status: Proposed
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

The home screen lists recent projects, with pins. [ADR-0068](0068-desktop-app-permissions.md)
gives the desktop app only the folders picked since it started, and left open what to store.

## Decision

- **Stored on the device, never in a project:** for each project, its ID, name, style, type, last
  opening, pin, picture ([ADR-0086](0086-project-picture.md)) and where it is.
- **In the browser**, the list is in IndexedDB, with the handle of the folder. The browser may ask
  for permission again when the project opens. A zip has no handle: its entry asks for the file.
- **In the desktop app**, the shell keeps the paths. The page asks to open "the third project", never
  a path, and the shell gives access to that folder only. A flaw in the page cannot reach a folder
  the user never picked.
- **A project not found** stays in the list, with its error. The user looks for its new place, and
  Fennec accepts the folder only if it holds the same project ID.
- **"Remove from the list"** touches no file.
- **"Delete project"**, desktop only, asks first, checks the ID, then has the shell move the folder to
  the trash of the system.

Rejected alternatives:

- Access to the whole disk: simpler, but it undoes ADR-0068.
- Paths kept by the page: a flaw could add its own.
- Deleting for good: nobody can undo it. Browsers cannot reach the trash, so they do not offer it.

## Consequences

- The shell gains a few commands in Rust, to review with care, and a way to reach the trash on
  three systems, which may need a dependency.
- Clearing the data of the site clears the list, not the projects.
