# ADR-0084: Create a project in its own new folder

- Status: Accepted
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

[ADR-0072](0072-create-projects-in-memory.md) makes the folder the user picks the project folder,
and writes nothing before the first save, because a wrong folder is easy to pick. The new project
screen now asks for a location and a slug ([ADR-0083](0083-project-identity.md)), and shows the
path it will create.

## Decision

This replaces, in ADR-0072, the choice of the folder and the moment of writing. Its other rules
stay.

- **The user picks a location**, such as `D:\Games`. Fennec creates `D:\Games\<slug>` in it.
- **A name already taken is refused**, whatever the folder holds, and compared without case: on
  Windows and macOS, `Moon` and `moon` are the same folder. The screen says so as soon as the name
  is typed, proposes the next free one (`moon-garden-2`), and "Create project" stays off.
- **"Create project" writes the files at once.** The folder is new and its path was shown, so
  nothing can be replaced or mixed.
- **The check is made again when creating**: another program may have made the folder meanwhile.
- **In browsers without folder access**, nothing changes: the project is a new zip, and there is
  no location to ask for nor name to compare.
- **The type of game** adds its folders, objects and events to the first scene
  ([ADR-0088](0088-scene-styles.md)).

Rejected alternatives:

- Accepting an empty folder of that name: one more rule to explain, for a rare case.
- Adding "-2" without asking: the slug never changes, so the user must see it.

## Consequences

- A repository created first on a host and cloned cannot become the project folder. The
  alternative is to create the project, then publish it from Fennec, once Git support exists.
- In the browser and in the desktop app, the location gives access to its other folders until the
  page or the app closes ([ADR-0068](0068-desktop-app-permissions.md)). The editor reads their
  names only, to compare them.
