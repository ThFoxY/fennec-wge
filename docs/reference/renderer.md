# Renderer

`@fennec-wge/renderer` draws a running game on a page. It reads the game state and never
changes it, so a game runs the same with or without it
([ADR-0046](../adr/0046-renderer-interface.md)). This page is for contributors who embed a
game in a page, write a backend, or add something to draw.

## Drawing a game

```ts
import { Renderer } from "@fennec-wge/renderer";
import { createPixiBackend } from "@fennec-wge/renderer/pixi";
import { createGame, startBrowserHost } from "@fennec-wge/runtime";
import { CORE_OBJECT_TYPES } from "@fennec-wge/plugins-core";

const backend = await createPixiBackend({
  canvas,
  data: project,
  imageUrl: (path) => `/game/${path}`,
});
const game = createGame({
  data: project,
  objectTypes: CORE_OBJECT_TYPES,
  seed: 1,
});
const renderer = new Renderer({ game, data: project, backend });
renderer.resize(
  container.clientWidth,
  container.clientHeight,
  window.devicePixelRatio,
);

startBrowserHost({
  game,
  onTick: () => renderer.capture(),
  onFrame: (alpha) => renderer.draw(alpha),
});
```

- `capture()`, after each tick, keeps the state of the tick just run and the one before.
  The browser host skips it for ticks a frame will not draw.
- `draw(alpha)` draws between those two states: `alpha` 0 is the previous one, 1 the last.
  Motion is smooth at any refresh rate, one tick (1/60 s) behind logic. It shows only
  captured states: a change made after the last capture shows at the next one.
- `resize(width, height, devicePixelRatio)` fits the screen into the space given, in CSS
  pixels, and returns where it went. The backend draws at that pixel ratio. Call it again
  when the space changes.
- `destroy()` frees the GPU resources.

`imageUrl` turns an image's project path, such as `assets/sprites/hero.png`, into a URL
the page can fetch. `createPixiBackend` loads every image of the project and sends it to
the GPU before it resolves, and fails with the image's path when one cannot be loaded or is smaller than its
grid. On a failure, it frees everything it made.

## What is drawn

Every entity with a `Position` and a `Sprite` is drawn. A `Sprite`, from
`@fennec-wge/runtime`, names an image, a cell of its grid (or `null` for a plain image)
and whether it is flipped horizontally. It is game state: logic sets it, the renderer
only reads it. Built-in
objects add it for you: Backdrop shows one picture, Active changes the cell as its
animation plays.

- **Order.** By layer, the scene's first layer at the back; within a layer, by creation
  order, which is the order of `instances.jsonl`. A layer is an index from 0; an entity
  with no `SceneInstance` is on layer 0.
- **Position** is the sprite's top-left corner, in game pixels. In pixel mode, sprites and
  the camera land on whole game pixels.
- **Size.** A sprite has the size of its picture, unless its entity has a `Size`: the picture
  then repeats or is stretched to fill it
  ([ADR-0071](../adr/0071-size-and-variables-per-instance.md)).
- **Camera.** The scene's `Camera` is the point at the center of the screen. The screen
  stays inside the scene; a scene smaller than the screen is centered on it.
- **Background.** The scene's `backgroundColor` fills the screen.
- **Text.** An entity with a `Position` and a `Label` (`text`, `size` in game pixels,
  `color`) is drawn as text in the browser's sans-serif font, with sprites in the same
  order. The Text and Counter objects add it ([ADR-0058](../adr/0058-text-and-fixed-layers.md)).
- **Fixed layers.** A layer whose `followsCamera` is `false` ignores the camera: its
  positions are screen pixels, as for a HUD.

## Filtering

An image is drawn with its own `filtering`, or the project's `textureFiltering` when it
says `"project"` ([ADR-0048](../adr/0048-image-settings-files.md)):

- `"pixel"`: nearest-neighbor, sharp pixels, for pixel art;
- `"smooth"`: linear, for drawn or photographic art.

`resolveFiltering(image, project)` gives the result.

## Screen size

The game always sees its own resolution, set in `fennec.json`. The screen keeps its
proportions, is as large as the space allows and is centered, with bars around it
([ADR-0051](../adr/0051-game-screen-fit-and-scroll-keys.md)). With pixel filtering, the
scale is a whole number of device pixels per game pixel, so every pixel has the same size;
only when the space is smaller than the game does it shrink by any factor. `fitScreen`
computes this, and can be tested on its own.

## Graphics APIs

The PixiJS backend uses WebGPU when the browser gives it and it starts and takes the
images, and WebGL2 otherwise, on a fresh copy of the canvas that takes the old one's place ([ADR-0047](../adr/0047-backend-selection.md)). Older APIs (WebGL1, Canvas 2D)
are not used. Pass `preference: "webgpu"` or `"webgl2"` to use only that one: when it is
missing or does not start, `createPixiBackend` throws a `BackendUnavailableError`. `renderer.backendName` tells which
API runs.

PixiJS keeps some state per module, sized for the first renderer made. Do not
mix WebGPU and WebGL2 in one document: put each in its own frame, as the render demo does. A
renderer can take the place of another with the same API, as in the scene editor.

The backend runs on pages whose Content Security Policy forbids `unsafe-eval`: it loads
PixiJS's replacement for the functions PixiJS would write at run time
([ADR-0070](../adr/0070-scene-editor-draws-with-the-game-renderer.md)). Images given as
`blob:` URLs need `connect-src blob:` in that policy.

## Writing a backend

A backend implements `RenderBackend`: its `name`, `resize(fit)`, `draw(frame)` and
`destroy()`. A `Frame` is plain data: the background color and its `items`, from back to
front, each with its position on the screen in game pixels: a sprite (`kind: "sprite"`,
image, cell, flip, and `size` when it is not the picture's) or a label (`kind: "label"`, text, size, color). The
renderer's tests use a fake backend that only stores frames. Only the backend imports a
graphics library; it lives in its own entry point, such as `@fennec-wge/renderer/pixi`.

## The render demo

Run `pnpm demo:render` from the repository root. It opens a page with the demo project,
a fennec in the desert, drawn twice: with WebGPU on the left and WebGL2 on the right. Each
view says which API it really uses. Walk with the arrow keys, or W, A, S and D by position
(Z, Q, S and D on AZERTY). `pnpm test:e2e` checks both views in Chromium. `index.html?views=webgl2` starts only the
listed views; CI uses it, as its software WebGPU is too slow to test.
