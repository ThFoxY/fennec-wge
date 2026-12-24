# @fennec-wge/editor

The Fennec editor, a SolidJS web app ([ADR-0011](../../docs/adr/0011-solidjs-for-the-editor.md)).
It opens a game project from a folder (Chromium browsers) or a zip file (every browser),
shows what it holds and its problems, imports images with a preview of their grid, and
saves. The scene editor comes in M9, the event editor in M10 and the preview in M11: see
[ROADMAP.md](../../ROADMAP.md).

|                       |                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------ |
| Layer                 | Authoring (see [ARCHITECTURE.md](../../ARCHITECTURE.md))                                                     |
| Internal dependencies | `@fennec-wge/format`, `@fennec-wge/cli` (`project-rules` only), `@fennec-wge/renderer` (grid geometry only)  |
| Decisions             | [ADR-0066](../../docs/adr/0066-editor-state-is-the-project-text.md) (state), [ADR-0067](../../docs/adr/0067-project-storage-per-platform.md) (files) |

## Usage

From the repository root:

```sh
pnpm editor:dev                                              # opens the editor in the browser
pnpm --filter @fennec-wge/editor exec playwright install     # once, before the tests below
pnpm --filter @fennec-wge/editor run test:e2e                # Chromium, Firefox and WebKit
```

To try it, open the folder `apps/demo/project`, or a zip of it.

## Source files

| File                                  | Role                                                                      |
| ------------------------------------- | ------------------------------------------------------------------------- |
| `app.tsx`, `image-dialog.tsx`         | The window, and the dialog that imports an image or changes its settings  |
| `open-project.ts`                     | The open project: edits, unsaved changes, saving                          |
| `read-project.ts`                     | Reads a storage into the files `@fennec-wge/format` takes                 |
| `project-storage.ts`                  | The interface of a place that holds a project                             |
| `folder-storage.ts`, `zip-storage.ts` | A folder on disk, and a zip file                                          |
| `browser-folder.ts`, `desktop-folder.ts` | Calls to the disk, from Chromium and from the desktop app              |
| `image-import.ts`                     | Paths and grids of images                                                 |
| `browser-files.ts`                    | Folder picker, downloads, and the question before closing                 |
