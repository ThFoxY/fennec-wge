# ADR-0076: Play a scene in an isolated page, from JavaScript the editor compiles

- Status: Proposed
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

The Play button must run the game being edited. Its events are compiled to code
([ADR-0014](0014-events-compiled-to-typescript.md)), and the editor's Content Security Policy
forbids code made at run time: in the desktop app, the page can write to the disk
([ADR-0068](0068-desktop-app-permissions.md)). A project can come from someone else. The
compiler is meant to turn any sheet into harmless code, but a mistake in it must not open the
files of the user.

## Decision

- **The game has its own page**, `play.html`, in a frame with `sandbox="allow-scripts"`: it has
  no origin, so it cannot reach the editor's page, its storage or its files. Its own policy
  allows its script, and code and images from memory. It has no network.
- **Messages are all they share.** The editor sends the project, the images and the compiled
  events. The page answers that it is ready, that the game runs, or why it stopped. The editor
  takes messages from this frame only, and shows the reason as text.
- **The page plays nothing outside such a frame.** Otherwise another site could put `play.html` in
  a frame, send it code, and run it with the rights of the editor.
- **The editor compiles to JavaScript.** `compileEventSheet` takes `language: "javascript"`: the
  same module without its types. Tests compare it with the TypeScript module once Node has removed
  its types. `fennec test` runs the same JavaScript.
- **One classic script.** A page without an origin can load modules only from a server that
  allows it, and the desktop app does not. A Vite plugin builds `play.js` in one file, for the
  build and for each request in development.
- **Play starts the scene shown, from its beginning**, with the edits, saved or not. Each start
  has a new page and a new random seed. A project with errors does not play.
- **The window of the game is over the editor**: nothing can be edited while it plays. Changes in
  a running game come with M11.

Rejected alternatives:

- Allowing code made at run time in the editor's page: a mistake in the compiler would give the
  disk to a project.
- An interpreter of events for the editor: it could differ from the game exported.
- Keys in the editor's page, sent to the game: the frame already gets them, in order.

## Consequences

- M11 can send changes to the same page, and M12 can start its web export from it.
- Checked on Windows, in the app: Tauri puts its functions in every frame there, but a command
  called from the isolated page has no effect, while the same command from the editor's page
  has. Its source limits them to the main page on macOS and Linux. An update of Tauri needs this
  check again.
- While the game has the focus, Escape goes to the game. The Tab key leaves the game.
- The script holds the renderer and the runtime a second time: 650 kB, loaded when a game starts.
