# Design

Editor UX principles and visual identity. The editor is built from M8; this document is
completed as it takes shape. Changes to these principles need an ADR.

## Editor UX principles

1. **Jam time is precious.** A new project, a first preview and an export each take a few
   clicks. Nothing blocks a beginner behind configuration.
2. **One model, two views.** Everything visible in the editor exists as readable text in
   the project folder. The visual event editor and the event text file show the same events
   ([ADR-0016](docs/adr/0016-own-event-text-syntax.md)).
3. **Events read like the text.** The event editor is a grid of events and objects, with a
   list and a text view of the same events
   ([ADR-0077](docs/adr/0077-event-editor-grid.md)).
4. **Show, don't hide.** Picked instances, variables and behavior state are visible while
   editing and debugging, never guessed.
5. **Zero-configuration defaults.** Built-in behaviors work as soon as they are added, and
   their settings explain themselves.
6. **Safe for teams.** The editor never writes noise (timestamps, window positions,
   selection) into tracked files; that state lives in `.fennec/`.
7. **Undo everything.** Every edit can be undone.
8. **Accessible.** Keyboard navigation for every action, visible focus, sufficient
   contrast, no information carried by color alone.
9. **Works everywhere the jam happens.** The latest two versions of Chrome, Edge, Firefox
   and Safari, and the desktop app ([ADR-0025](docs/adr/0025-browser-support.md)).

## Rules for fields and dialogs

1. **Fields that depend on a switch.** When the switch is off, they can never be edited. Ask: does
   the user need to know their value while it is off?
   - Yes: they stay in view, locked and dimmed. "Show the grid" locks width, height, color and
     opacity.
   - No: they are hidden. "Cut it into a grid" hides the columns and rows.

   A switch that needs another one is locked too, and says which to turn on first. Locked fields
   are `disabled`, not only dimmed, so that the keyboard and screen readers skip them.
2. **One line per family.** Small fields that go together share a line: width and height, color
   and opacity. A long column of fields is a sign that they need groups.
3. **Long lists have categories**, and a search that looks in all of them, as in the shortcuts.
4. **Undo rather than ask.** An edit never asks for confirmation. A deletion asks only when it
   takes other things with it, such as a folder with its content; otherwise a message offers
   "Undo".
5. **Two kinds of windows.** Dialogs hold fields, with a title bar. Messages (information,
   question, warning, error, deletion) hold a large icon, a title and a sentence. Long lists
   scroll inside them.
6. **Errors are shown where they are**, while typing, with the way to fix them.

## Visual identity

The look below is decided in [ADR-0093](docs/adr/0093-editor-visual-identity.md). Its colors are
variables at the top of `apps/editor/src/style.css`: use them, never a color of your own.

| Element         | Status                                                                           |
| --------------- | -------------------------------------------------------------------------------- |
| Name            | Fennec ([ADR-0001](docs/adr/0001-name-and-icon.md))                              |
| Tagline (draft) | The game engine for game jams. Small, fast, team-ready.                          |
| Icon            | A fennec fox whose eyes are a directional pad and a button. Source: `apps/desktop/src-tauri/icons/icon.svg`, copied to `apps/editor/public/` and `docs/public/` for browser tabs. |
| Colors          | Graphite: the grays of the logo and ivory. Green plays the game; red is an error or a deletion. Light and dark, following the system. Text has a contrast of at least 4.5:1. |
| Icons           | [Lucide](https://lucide.dev/license) only, copied as SVG.                        |
| Typography      | Inter, and JetBrains Mono for code, shipped with the editor.                     |

Rules for the icon and brand assets:

- Original artwork only, owned by the project and released under the project's license.
- Nothing that resembles the logo or branding of another engine
  ([ADR-0005](docs/adr/0005-independence-from-clickteam.md)).
- Source files (SVG) are committed next to the exported images.
