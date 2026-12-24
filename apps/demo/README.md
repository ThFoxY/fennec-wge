# @fennec-wge/demo

The render demo, the acceptance test of M3 to M6: one Fennec project, drawn twice on one
page, with WebGPU on the left and WebGL2 on the right. Each view says which graphics API it
really uses. In the desert, a fennec walks with the 8-direction behavior; in the cliffs
(`index.html?scene=cliffs`), a climber runs and jumps over solid ledges with the platform
behavior. Each scene's event sheet picks the animations; it is compiled when the demo is
built. Private; nothing depends on it.

|                       |                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Layer                 | Tooling (see [ARCHITECTURE.md](../../ARCHITECTURE.md))                                                                                |
| Internal dependencies | `@fennec-wge/format`, `@fennec-wge/runtime`, `@fennec-wge/renderer`, `@fennec-wge/plugins-core`; `@fennec-wge/compiler` at build time |
| Reference             | [Renderer](../../docs/reference/renderer.md#the-render-demo)                                                                          |

## Usage

From the repository root:

```sh
pnpm demo:render   # opens the demo in the browser, served by Vite
pnpm test:e2e      # end-to-end tests in Chromium
```

The first time, install Chromium for Playwright:
`pnpm --filter @fennec-wge/demo exec playwright install chromium`.

Walk with the arrow keys, or W, A, S and D by position (Z, Q, S and D on AZERTY); in the
cliffs, jump with Space, Up or W. Both views move together.

`index.html?replay=collect-gem` plays a replay of `project/replays/` instead of the
keyboard, and says whether the game reached the same state hash. **Record from the start**
reloads the scene and records it; **Stop and download** saves the session as a
`.replay.json` file, for a project's `replays/` folder. `pnpm test:replays` checks the
demo's replays headless.

`index.html?views=webgl2` starts only the views listed. In CI, the end-to-end tests use it:
the runners' software WebGPU is too slow and unreliable, so the WebGPU tests skip there.

## Files

| Path                                  | Role                                                                  |
| ------------------------------------- | --------------------------------------------------------------------- |
| `project/`                            | The demo's Fennec project: `pnpm fennec check apps/demo/project`      |
| `index.html`                          | The page: two views, each a frame showing `view.html`                 |
| `view.html`, `src/view.ts`            | One view: loads the project, starts the game and draws it             |
| `project/scenes/*/*.events`           | Each scene's logic: animation and camera, as events                   |
| `project/replays/`                    | Golden replays: the gem collected, the wall jumped                    |
| `src/demo-game.ts`                    | Starts a scene with its compiled event sheet; tested with Vitest      |
| `event-sheets-plugin.ts`              | Vite plugin: `.events` files import as compiled modules               |
| `server-address.ts`                   | The server's host and port, for the Vite and Playwright configs       |
| `e2e/render.spec.ts`                  | End-to-end tests: each view runs, animates, walks, and the page stays |
| `playwright.config.ts`                | Chromium, with WebGPU enabled; starts the Vite server                 |

Each view runs in its own frame because PixiJS keeps some state per module, sized for the
first renderer made: a WebGPU and a WebGL2 renderer cannot share one document. The views
listen to the page's keyboard, so one keyboard drives both.

The art (fennec, gems, desert tiles, sun) was made for this demo and is under the
repository's MIT license.
