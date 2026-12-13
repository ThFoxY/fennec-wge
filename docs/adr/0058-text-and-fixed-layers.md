# ADR-0058: Draw text with the system font, and fix layers to the screen

- Status: Proposed
- Date: 2026-12-12
- Deciders: @ThFoxY

## Context

M5 adds the Text and Counter objects, so a game can show a score. The renderer draws
sprites only ([ADR-0046](0046-renderer-interface.md)). The demo's scene is larger than the
screen and follows the player, so a score placed in the scene would scroll away.

## Decision

- **A `Label` component** in the runtime: the text, its size in game pixels, and its color
  `#rrggbb`. Object types set it as game state, like `Sprite`; renderers only read it.
- **The renderer draws labels with sprites,** by layer, then in creation order, so a text
  can be behind or in front of a sprite. The PixiJS backend draws a label as a PixiJS `Text`
  in the browser's sans-serif font, rebuilt only when its text, size or color changes. In
  pixel mode, labels land on whole game pixels, like sprites.
- **Fixed layers.** Each layer of `scene.json` gets a required `"followsCamera"` boolean.
  A layer that does not follow the camera does not scroll: its instances are placed in
  screen pixels, from the screen's top-left corner. It suits scores, lives and menus.
- **Text and Counter** in plugins-core: Text shows its `text` property, and Counter shows
  its number. Both have `size` and `color` properties.

Rejected alternatives:

- Bitmap fonts: crisp in pixel mode, but they need a font file and a generator; they can
  come with font assets later.
- An `onScreen` property on Text only: a sprite, such as a heart for lives, could not stay
  on screen.
- Moving the text with the camera each tick in events: it would shake between ticks, and
  every game would have to write it.

## Consequences

- Text looks a little different from one browser or OS to another. It is drawn only, never
  measured by game logic, so the game state stays the same everywhere.
- Font files, alignment and text width come later.
- Format v1 changes in place for `followsCamera`
  ([ADR-0039](0039-format-versioning-and-migrations.md)).
