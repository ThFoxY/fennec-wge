# ADR-0067: Reach project files through one storage interface per platform

- Status: Proposed
- Date: 2026-12-24
- Deciders: @ThFoxY (maintainer)

## Context

Chromium browsers can open a folder with the File System Access API; Firefox and Safari
cannot, and use zip files ([ADR-0025](0025-browser-support.md)). The desktop app has direct
file access ([ADR-0012](0012-tauri-for-desktop.md)). A project folder also holds files that
are not Fennec's (`.git`, notes, sounds), and Git or another program can change it while the
editor is open.

## Decision

- **One interface**, `ProjectStorage`: list the files, then apply a set of writes and
  removals. A folder and a zip implement it in M8; the desktop app adds its own.
- **Shared rules.** Which names are read, how deep, the size limits, and the checks with the
  built-in plugins move to `@fennec-wge/cli/project-rules`, which uses neither Node.js nor
  the disk. The editor and `fennec check` find the same problems
  in files; only `fennec check` sees empty folders.
- **Saving** does what `fennec format` does, and only writes files whose content changes.
  It is refused while the project has errors that formatting cannot fix. Other files are
  never touched.
- **Changes from outside.** Just before writing, the editor compares each file it will
  change with what it read. If one differs, nothing is written and the user is told which.
- **Case.** Writing next to a file or folder whose name differs only by case is refused, and
  the user is told what to rename: on Windows and macOS, it would replace that file.
- **Zip files** are read and written with `fflate`. The project may be in a folder of the
  zip. Names are read as UTF-8, whether or not the zip says so, as Windows leaves it out;
  other encodings are refused. Names that leave the folder, duplicate names, files that overlap and more than
  1 GiB unpacked are refused. Saving downloads a new zip, with the other files of the first one, and the same
  date on every file so that the same project gives the same bytes.

Rejected alternatives:

- The browser's private file system as a working copy: the user's folder and its Git
  history would not see the changes.
- Reading zip files with `DecompressionStream` and our own code: more code to maintain for
  untrusted input, to save about 10 KB.

## Consequences

- Each file is replaced whole, but a save of several files is not all or nothing, unlike
  `fennec format`: the File System Access API cannot move files as a group. A save that
  fails halfway can be tried again: the editor remembers what it may have written.
- A folder emptied by a rename stays, where `fennec format` removes it. Git ignores it.
- Zip files lose dates, permissions and empty folders. `fflate` does not compare checksums:
  a damaged zip, or one that claims a wrong size for a file, is found only if its content
  no longer reads as a project.
- The File System Access API does not say whether a file is a symbolic link, so the editor
  cannot report links as `fennec check` does. It reads only the folder the user picked.
- After downloading a zip, the editor counts the project as saved: a browser does not say
  whether the user kept the file.
