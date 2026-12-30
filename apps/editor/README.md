# @fennec-wge/editor

The Fennec editor, a SolidJS web app ([ADR-0011](../../docs/adr/0011-solidjs-for-the-editor.md)).
It creates a game project, or opens one from a folder (Chromium browsers) or a zip file (every
browser), shows what it holds and its problems, imports images with a preview of their grid,
makes objects and changes their animations, behaviors and variables, edits scenes and their events,
renames and removes scenes and objects, plays a scene, and saves. Every edit can be undone. The
live preview comes in M11: see [ROADMAP.md](../../ROADMAP.md).

|                       |                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------ |
| Layer                 | Authoring (see [ARCHITECTURE.md](../../ARCHITECTURE.md))                                                     |
| Internal dependencies | `@fennec-wge/format`, `@fennec-wge/cli` (`project-rules` only), `@fennec-wge/compiler` (to read, change and write events), `@fennec-wge/renderer`, `@fennec-wge/plugins-core` and `@fennec-wge/runtime` (to draw and play scenes) |
| Decisions             | [ADR-0066](../../docs/adr/0066-editor-state-is-the-project-text.md) (state), [ADR-0067](../../docs/adr/0067-project-storage-per-platform.md) (files), [ADR-0069](../../docs/adr/0069-undo-and-redo-keep-earlier-files.md) (undo), [ADR-0070](../../docs/adr/0070-scene-editor-draws-with-the-game-renderer.md) (scenes), [ADR-0084](../../docs/adr/0084-create-projects-in-their-own-folder.md) and [ADR-0088](../../docs/adr/0088-scene-styles.md) (new projects), [ADR-0073](../../docs/adr/0073-rename-objects-in-event-sheets.md) (renaming and removing), [ADR-0074](../../docs/adr/0074-names-events-take-from-objects.md) (variables and animations in events), [ADR-0075](../../docs/adr/0075-event-editor-edits-the-syntax-tree.md) (events), [ADR-0077](../../docs/adr/0077-event-editor-grid.md) (their grid), [ADR-0078](../../docs/adr/0078-event-sections.md) (sections), [ADR-0079](../../docs/adr/0079-xor-lines.md) (`xor`), [ADR-0080](../../docs/adr/0080-event-titles-and-comments.md) (names and comments), [ADR-0076](../../docs/adr/0076-play-in-an-isolated-page.md) (playing), [ADR-0087](../../docs/adr/0087-scene-order-and-main-scene.md) (order of scenes), [ADR-0093](../../docs/adr/0093-editor-visual-identity.md) (look) |

## Licenses of what it ships

The icons come from [Lucide](https://lucide.dev), the fonts are Inter and JetBrains Mono. Their
licenses are in [public/licenses/](public/licenses/), which the built editor contains. To add an
icon, copy its SVG from Lucide into `src/icons/` as it is, and list it in `src/icon.tsx`.

## Usage

From the repository root:

```sh
pnpm editor:dev                                              # opens the editor in the browser
pnpm --filter @fennec-wge/editor exec playwright install     # once, before the tests below
pnpm --filter @fennec-wge/editor run test:e2e                # Chromium, Firefox and WebKit
```

To try it, open the folder `apps/demo/project`, or a zip of it.

## Keys in the scene

| Key                                | Action                                                        |
| ---------------------------------- | ------------------------------------------------------------- |
| Arrows                             | Move the selection by one grid step, or the view if none      |
| Shift + arrows                     | Move the selection by one pixel                               |
| Enter                              | Place the chosen object in the center of the view             |
| Delete, Backspace                  | Remove the selection                                          |
| X, Y, Width and Height fields      | Place and size the instance selected, as dragging does        |
| Escape                             | Cancel a drag, stop placing, or clear the selection           |
| `+`, `-`, `0`                      | Zoom in, zoom out, show the whole scene                       |
| Ctrl/Cmd + Z, Ctrl/Cmd + Shift + Z | Undo, redo, anywhere but in a text field (Ctrl + Y also redoes) |

## Keys in the project tree

| Key                  | Action                                          |
| -------------------- | ----------------------------------------------- |
| Alt + Up, Alt + Down | Move the scene; the game starts with the first  |

## Keys in the events

| Key                  | Action                                                                       |
| -------------------- | ---------------------------------------------------------------------------- |
| Up, Down             | Go to the line above or below                                                |
| Enter, double click  | Change the line, the event, the section or the comment                               |
| Alt + Up, Alt + Down | Move it; a condition moves with its `or` or `xor` lines                              |
| F2, or double click on a value | Change the value in its place: Enter keeps it, Escape does not     |
| Delete, Backspace    | Remove it                                                                    |

## Source files

| File                                  | Role                                                                      |
| ------------------------------------- | ------------------------------------------------------------------------- |
| `app.tsx`, `image-dialog.tsx`         | The window, and the dialog that imports an image or changes its settings  |
| `window-frame.tsx`                    | The bar at the top, and the buttons that open a project                   |
| `home.tsx`, `home.css`, `links.tsx`   | The home page: the projects opened on this device, and links              |
| `recent-list.ts`, `recent-projects.ts`, `project-places.ts` | What the home page does with projects, the list the browser keeps, and where they are |
| `picture-dialog.tsx`, `project-picture.ts` | The dialog that changes the picture of a project, and the pictures taken of scenes |
| `menu.tsx`                            | The menu behind three dots                                                |
| `icon.tsx`, `icons/`                  | Icons from Lucide, and buttons with an icon                               |
| `object-thumbnail.tsx`                | The picture of an object in lists, and the icon of its type               |
| `style.css`, `frame.css`, `events.css`, `event-lines.css`, `event-sections.css`, `fonts.css` | Colors and controls, the window and the scene, the events, and the fonts |
| `create-dialogs.tsx`, `form-dialog.tsx` | The dialogs that create or change a scene or an object, and the frame every dialog shares |
| `new-project.tsx`, `new-project.css`  | The New project window                                                    |
| `kits.ts`, `../kits/`                 | Styles and types of games, and the projects a new one can start from      |
| `scene-list.tsx`                      | The scenes in the project tree, and their order                           |
| `create-project.ts`                   | Creates a project, scenes, and objects                                    |
| `manage-project.ts`                   | Changes, renames and removes scenes, objects and the variables of the game |
| `object-dialog.tsx`, `object-draft.ts` | The dialog that changes an object, and what it holds until it is applied |
| `animation-fields.tsx`, `pictures.tsx` | Animations and their preview, and the choice of an image and its cells |
| `behavior-fields.tsx`                 | Behaviors of an object and their settings                                 |
| `variable-fields.tsx`, `variable-rows.ts` | Variables of an object, a scene or the game                        |
| `fields.tsx`, `section.tsx`           | The number and check box fields that dialogs share, and the parts of a panel |
| `project-panels.tsx`                  | The project tree (scenes, objects, images), and the problems              |
| `object-tree.tsx`, `folder-dialog.tsx`, `folders.css` | The objects in their folders, and the dialog of a folder  |
| `folders.ts`, `folder-edits.ts`       | The folders of a project as a tree, and their edits                       |
| `scene-editor.tsx`, `scene-overlay.tsx` | The scene editor, and the lines and size handles over the scene |
| `instance-panel.tsx`, `layers-panel.tsx` | The settings of the instance selected, and the layers |
| `scene-state.ts`, `scene-gestures.ts` | What the scene editor remembers, and what the pointer and keys do         |
| `scene-view.ts`, `scene-canvas.ts`    | Looks and places of instances, and the canvas the renderer draws on       |
| `scene-edits.ts`                      | Edits of instances and layers                                             |
| `event-editor.tsx`, `event-tools.tsx`, `event-editor-dialog.tsx` | The event editor, its tools, and the dialog open over it |
| `event-rows.ts`, `event-phrases.ts`   | A sheet as rows and columns, and its lines as sentences                   |
| `event-grid.tsx`, `event-text.tsx`, `event-panel.tsx` | The grid and the list, the text, and the event selected    |
| `event-view.tsx`, `phrase-row.tsx`, `value-in-place.tsx` | What these share: a row, a sentence, and the field of a value |
| `line-dialog.tsx`, `statement-fields.tsx`, `value-field.tsx` | The dialog of a condition or an action, its menus, and its values |
| `event-dialogs.tsx`, `color-fields.tsx` | The dialogs of an event, a section, a comment and a function, and the choice of colors |
| `event-section.tsx`, `section-icon.tsx`, `event-colors.ts` | The bar of a section, its menu, what is dragged to it, its icon and its colors |
| `section-edits.ts`, `folded-sections.ts` | The edits of sections, and which ones are folded on this device        |
| `event-sheets.ts`, `event-edits.ts`, `event-tree.ts` | The sheets of a project, their edits, and the places in their tree |
| `event-line.ts`, `event-members.ts`   | A line while menus edit it, and what the menus offer                      |
| `play-dialog.tsx`, `play-game.ts`     | The window that plays a scene, and what it sends to the page of the game  |
| `play-page.ts`, `../public/play.html` | The isolated page that runs the game, built by `../play-page-plugin.ts`   |
| `play-message.ts`                     | The messages between the two                                              |
| `open-project.ts`                     | The open project: edits, undo and redo, unsaved changes, saving           |
| `read-project.ts`                     | Reads a storage into the files `@fennec-wge/format` takes                 |
| `project-storage.ts`                  | The interface of a place that holds a project                             |
| `folder-storage.ts`, `zip-storage.ts` | A folder on disk, and a zip file                                          |
| `browser-folder.ts`, `desktop-folder.ts` | Calls to the disk, from Chromium and from the desktop app              |
| `image-import.ts`                     | Paths and grids of images                                                 |
| `browser-files.ts`                    | Folder picker, downloads, and the question before closing                 |
