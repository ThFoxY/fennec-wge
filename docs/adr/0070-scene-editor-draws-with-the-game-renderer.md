# ADR-0070: Draw the scene editor with the game's renderer, without running the game

- Status: Proposed
- Date: 2026-12-25
- Deciders: @ThFoxY (maintainer)

## Context

The scene editor (M9) must show a scene as the game does, zoom, and move over it. The game
draws through a `RenderBackend` that takes plain frames
([ADR-0046](0046-renderer-interface.md)). How an object looks is decided by its plugin, in
code ([ADR-0050](0050-object-type-plugin-api.md)). A project can also use a plugin the editor
does not have, and some computers have neither WebGPU nor WebGL2.

## Decision

- **The game's backend, the editor's frames.** The editor builds the frames itself, for any
  position and zoom, and gives them to the same PixiJS backend as the game. It loads it only
  when a scene opens.
- **Looks come from plugins.** For each object, the editor asks its plugin to make one instance
  in a world of its own, and reads the sprite or the text it got. No game runs, so events
  cannot change what is edited.
- **Lines on top.** The scene's edge, the grid and the selection are SVG over the canvas. An
  object that shows nothing here, such as one of an unknown plugin, gets a box. When the
  graphics cannot start, every instance gets one, with the reason, and editing still works.
- **One layer at a time.** Only the instances of the chosen layer can be selected, so a large
  background is never dragged by mistake. A layer fixed to the screen shows the edge of the
  game's screen.
- **Keyboard.** Every action has a key, and a list gives the instances of the layer.
- **No code made at run time.** PixiJS writes functions while it runs, which the editor's
  Content Security Policy forbids. The backend loads PixiJS's own replacement for them, in
  games too, so they also run on sites with such a policy.

Rejected alternatives:

- Running the game, paused: the camera, the events and the screen size would get in the way.
- Drawing with SVG or Canvas 2D: a second renderer, which would differ from the game.
- Allowing `unsafe-eval` in the policy: it would weaken the protection of the desktop app,
  which can write to the disk.

## Consequences

- What the editor shows is what the game draws at its first tick, with the same filtering.
- New images, or new settings, make a new backend: a short wait, with the old picture shown.
- A text's size is measured by the browser, so its selection box is approximate.
- Zoom stops at 800 %: texts are drawn at the zoom, and a long one would not fit in a texture.
- A small file can hold a huge picture. Above 100 million pixels for all the images, the
  editor draws none, says why, and shows boxes: the scene can still be edited.
- Texts have no such limit yet: many long texts in large sizes are slow and take a lot of
  memory.
- Plugins of the community (after v0.1) will need to be loaded for the editor to show them.
