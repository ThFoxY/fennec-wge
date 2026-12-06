# @fennec-wge/renderer

Draws a running Fennec game: the renderer reads the game state after each tick and draws
frames between the last two ticks, through a backend. It never changes game state. The
PixiJS v8 backend uses WebGPU, or WebGL2 when WebGPU is missing.

|                       |                                                                              |
| --------------------- | ---------------------------------------------------------------------------- |
| Layer                 | Runtime (see [ARCHITECTURE.md](../../ARCHITECTURE.md))                       |
| Status                | Sprites, camera, interpolation, filtering, screen fit (M3)                   |
| Internal dependencies | `@fennec-wge/runtime`                                                        |
| External dependencies | [PixiJS](https://pixijs.com) v8, in the `./pixi` entry only                  |
| Reference             | [Renderer](../../docs/reference/renderer.md), ADR-0046 to ADR-0048, ADR-0051 |

## Usage

```ts
import { Renderer } from "@fennec-wge/renderer";
import { createPixiBackend } from "@fennec-wge/renderer/pixi";

const backend = await createPixiBackend({
  canvas,
  data: project,
  imageUrl: (path) => path,
});
const renderer = new Renderer({ game, data: project, backend });
renderer.resize(width, height, window.devicePixelRatio);
// After each tick: renderer.capture(). Each frame: renderer.draw(alpha).
```

`pnpm demo:render`, from the repository root, opens the render demo (`apps/demo`).

## Source files

| File                   | Role                                                                      |
| ---------------------- | ------------------------------------------------------------------------- |
| `renderer.ts`          | `Renderer`: snapshots, interpolation, camera, draw order; backend types   |
| `images.ts`            | Filtering of an image, and the region of a grid cell                      |
| `screen.ts`            | `fitScreen`: the screen's size and place, with whole scales for pixel art |
| `pixi/pixi-backend.ts` | The PixiJS backend: image loading, textures, drawing                      |
| `pixi/start-renderer.ts` | The graphics API choice, with the fallback from WebGPU to WebGL2        |

The PixiJS backend is tested in a real browser by the demo's end-to-end tests
(`pnpm test:e2e`); everything else by unit tests with a fake backend.
