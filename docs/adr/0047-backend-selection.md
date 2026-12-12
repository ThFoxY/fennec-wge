# ADR-0047: Choose WebGPU when it works, WebGL2 otherwise, and nothing older

- Status: Proposed
- Date: 2026-12-06
- Deciders: @ThFoxY

## Context

[ADR-0013](0013-renderer-interface-with-pixijs.md) chooses PixiJS v8 with WebGPU and a
WebGL2 fallback. Browsers in Fennec's support range
([ADR-0025](0025-browser-support.md)) all have WebGL2; WebGPU is missing on some systems,
or present but blocked by drivers. PixiJS also has WebGL1 and Canvas 2D renderers.
Developers need to see which API their game really uses, and to test each one.

## Decision

- **Order.** With the `"auto"` preference, the PixiJS backend asks the browser for a
  WebGPU adapter; if it gets one, it starts WebGPU and sends every image to the GPU at
  once. When there is no adapter, or the WebGPU renderer fails to start or to take the
  images (some drivers lose the device at once; some software GPUs cannot copy images),
  it uses WebGL2, on a fresh copy of the canvas.
- **Forcing.** The preference can be `"webgpu"` or `"webgl2"` to use only that API.
  When it is missing or does not start, `createPixiBackend` throws a
  `BackendUnavailableError` that says so, instead of falling back silently.
- **Nothing below WebGL2.** No WebGL1, no Canvas 2D. A browser that offers only WebGL1
  gets a `BackendUnavailableError`.
- **Visible.** The backend's `name` says which API runs; the demo shows it.
- **Lean.** The backend loads none of PixiJS's DOM, events or accessibility extensions:
  the game reads input through its host, and the events system would run a second frame
  loop.

Rejected alternatives:

- WebGL2 first: safer today, but WebGPU is the future target and would get little use.
- Canvas 2D as a last resort: slow, and it would need its own tests for little gain on
  supported browsers.

## Consequences

- The render demo shows both APIs side by side, and the end-to-end test checks each one.
- End-to-end tests run in Chromium from M3, on Linux in CI. CI runners have only a
  software WebGPU, too slow to animate and unreliable at uploading images, so CI checks
  the WebGL2 view alone; WebGPU is checked on machines with a real GPU. Firefox and WebKit join when
  the editor's tests start ([ADR-0025](0025-browser-support.md)).
- PixiJS keeps some state per module (its default batch shader, sized for the first
  renderer made), so a WebGPU and a WebGL2 renderer cannot share one document. A game has
  one renderer; the demo puts each view in its own frame.
