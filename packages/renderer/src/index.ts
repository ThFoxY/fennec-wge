/**
 * @fennec-wge/renderer: the Fennec renderer interface (docs/adr/0046). It reads the game
 * state and draws it through a backend; it never changes the game. The PixiJS backend,
 * with WebGPU and a WebGL2 fallback, is in `@fennec-wge/renderer/pixi` (docs/adr/0047), so
 * that this entry loads no graphics library and runs in Node.js.
 */
export { cellRegion, gridSize, type ImageRegion, resolveFiltering } from "./images.ts";
export {
  type BackendName,
  type BackendPreference,
  type DrawnItem,
  type DrawnLabel,
  type DrawnSize,
  type DrawnSprite,
  type Frame,
  type RenderBackend,
  Renderer,
  type RendererOptions,
  viewStart,
} from "./renderer.ts";
export { fitScreen, type ScreenFit, type ScreenSpace } from "./screen.ts";
