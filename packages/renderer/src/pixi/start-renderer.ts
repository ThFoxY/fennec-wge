/**
 * Picks the graphics API (docs/adr/0047): WebGPU when it starts, WebGL2 otherwise. Kept
 * apart from PixiJS so the choice can be tested in Node.js with fake probes.
 */
import type { BackendPreference } from "../renderer.ts";

/** Thrown when the graphics API asked for is not available in this browser. */
export class BackendUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "BackendUnavailableError";
  }
}

/** A graphics API as PixiJS names it. */
export type PixiApi = "webgpu" | "webgl";

/** What `startRenderer` asks the browser and the graphics library. */
export interface RendererProbes<Result> {
  /** Tells whether the browser offers a WebGPU adapter. */
  webgpuSupported(): Promise<boolean>;
  /** Tells whether the browser offers WebGL. */
  webglSupported(): boolean;
  /** Starts a renderer with the API. May throw, even after a probe said yes. */
  create(api: PixiApi): Promise<Result>;
}

/**
 * Starts a renderer with the API preferred. With `auto`, a WebGPU renderer that fails to
 * start, as happens when the adapter is found but its device is lost, falls back to WebGL2.
 * Throws `BackendUnavailableError` when the API asked for is missing or does not start.
 */
export async function startRenderer<Result>(
  preference: BackendPreference,
  probes: RendererProbes<Result>,
): Promise<Result> {
  if (preference !== "webgl2") {
    if (await probes.webgpuSupported()) {
      try {
        return await probes.create("webgpu");
      } catch (error) {
        if (preference === "webgpu") {
          throw new BackendUnavailableError(`WebGPU did not start: ${reason(error)}`, {
            cause: error,
          });
        }
      }
    } else if (preference === "webgpu") {
      throw new BackendUnavailableError("WebGPU is not available in this browser");
    }
  }
  if (!probes.webglSupported()) {
    throw new BackendUnavailableError(
      preference === "auto"
        ? "Neither WebGPU nor WebGL2 is available in this browser"
        : "WebGL2 is not available in this browser",
    );
  }
  return probes.create("webgl");
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
