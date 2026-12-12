/**
 * @fennec-wge/renderer/pixi: the PixiJS v8 backend of the Fennec renderer, with WebGPU and
 * a WebGL2 fallback (docs/adr/0047). Browser only. Kept apart from the main entry so that
 * code that does not draw never loads PixiJS.
 */
export { createPixiBackend, type PixiBackendOptions } from "./pixi-backend.ts";
export { BackendUnavailableError } from "./start-renderer.ts";
