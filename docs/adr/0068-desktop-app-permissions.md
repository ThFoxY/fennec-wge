# ADR-0068: Give the desktop app only the folder the user picks

- Status: Proposed
- Date: 2026-12-24
- Deciders: @ThFoxY (maintainer)

## Context

The desktop app is a Tauri 2 shell around the web editor
([ADR-0012](0012-tauri-for-desktop.md)). It opens projects that can come from anywhere, and
unlike a browser, nothing limits what it may do on the disk except its own permissions. The
editor reaches files through one interface
([ADR-0067](0067-project-storage-per-platform.md)).

## Decision

- **No Rust code of our own.** The shell opens a window and loads Tauri's `dialog` and `fs`
  plugins. The logic stays in `apps/editor`, which loads its desktop part only in the app.
- **Scope.** The page may read and write only in the folders picked in the system's dialog
  since the app started, and never in their `.git`, whose hooks are programs. Links that
  lead out of a folder are refused. Only the commands the editor uses are allowed.
- **Links** inside a project stop it from opening, with their path: `fennec check` reports
  them as errors too.
- **Writing.** A file is written in `.fennec/`, then moved into place, so a crash or a full
  disk never leaves half a file.
- **Content Security Policy.** The built page has one, the same in the browser and in the
  app: its own files, images from memory, and the calls to the app. No inline script.
- **Folders only.** The app does not open zip files: it does not need them.
- **No installers yet.** `tauri build` gives a program file; packages and signing come with
  the release workflow (M12).

Rejected alternatives:

- Our own file commands in Rust: finer control, but more code to review and test on three
  systems, for what the plugins and their scope already do.
- A fixed scope such as the home folder: simpler, but a flaw in the page would open all of it.

## Consequences

- Folders picked earlier stay reachable until the app closes: Tauri has no call to take a
  folder back.
- The user picks the folder again each time the app starts. Remembering recent projects needs
  a decision on what to store.
- Tauri replaces `window.confirm` with a version that answers later: code shared with the
  browser must `await` it.
- Images are read whole when a project opens and after each save. Large projects will need
  them on demand.
- The app uses the system's web view: WebView2 on Windows, WebKit on macOS and Linux.
