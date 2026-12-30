# @fennec-wge/desktop

The Fennec desktop app: a Tauri 2 shell around the [web editor](../editor/README.md), which
opens and saves project folders on Windows, macOS and Linux
([ADR-0012](../../docs/adr/0012-tauri-for-desktop.md)). It has no logic of its own: the
editor does the work, with Tauri's plugins for the folder picker and the files. The shell
keeps the paths of recent projects itself: the page asks for a project by its ID, never by a path
([ADR-0085](../../docs/adr/0085-recent-projects.md)).

|           |                                                                                    |
| --------- | ---------------------------------------------------------------------------------- |
| Layer     | Authoring (see [ARCHITECTURE.md](../../ARCHITECTURE.md))                           |
| Decisions | [ADR-0068](../../docs/adr/0068-desktop-app-permissions.md) (permissions, writing) |

## Usage

It needs the [Rust toolchain](https://rustup.rs) and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/); nothing else in the
repository does, so `pnpm verify` leaves it out. From the repository root:

```sh
pnpm desktop:dev      # opens the app, with the editor served by Vite
pnpm desktop:build    # builds the program in apps/desktop/src-tauri/target/release/
```

The first build compiles Tauri and takes several minutes.

## Files

| Path                                | Role                                                              |
| ----------------------------------- | ----------------------------------------------------------------- |
| `src-tauri/src/main.rs`             | Opens the window, keeps it on the editor and loads the plugins    |
| `src-tauri/src/recent.rs`           | Remembers where recent projects are, gives access to one, or moves it to the trash |
| `src-tauri/src/pages.rs`            | Opens the pages of Fennec, or a folder, outside the window        |
| `src-tauri/tauri.conf.json`         | Window, build commands, icons                                     |
| `src-tauri/capabilities/main.json`  | What the page may ask of the system; keep it as short as possible |
| `src-tauri/icons/`                  | `icon.svg` and the files `tauri icon` makes from it  |
