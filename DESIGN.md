# Design

Editor UX principles and visual identity. The editor is built from M8; this document is
completed as it takes shape. Changes to these principles need an ADR.

## Editor UX principles

1. **Jam time is precious.** A new project, a first preview and an export each take a few
   clicks. Nothing blocks a beginner behind configuration.
2. **One model, two views.** Everything visible in the editor exists as readable text in
   the project folder. The visual event editor and the event text file show the same events
   ([ADR-0016](docs/adr/0016-own-event-text-syntax.md)).
3. **Events read like the text.** The event editor is a list; each row shows conditions on
   the left and actions on the right ([ADR-0026](docs/adr/0026-event-editor-list-layout.md)).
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

## Visual identity

| Element         | Status                                                                           |
| --------------- | -------------------------------------------------------------------------------- |
| Name            | Fennec ([ADR-0001](docs/adr/0001-name-and-icon.md))                              |
| Tagline (draft) | The game engine for game jams. Small, fast, team-ready.                          |
| Icon            | A fennec fox whose eyes are a directional pad and a button. Source: `apps/desktop/src-tauri/icons/icon.svg`, copied to `apps/editor/public/` and `docs/public/` for browser tabs. |
| Colors          | Graphite, ivory and red, like a retro console; errors are amber, to stand apart from the red accent. Light and dark, following the system. Values: `apps/editor/src/style.css`. Text has a contrast of at least 4.5:1. |
| Typography      | The system's font: nothing to download, and native on each OS.                   |

Rules for the icon and brand assets:

- Original artwork only, owned by the project and released under the project's license.
- Nothing that resembles the logo or branding of another engine
  ([ADR-0005](docs/adr/0005-independence-from-clickteam.md)).
- Source files (SVG) are committed next to the exported images.
