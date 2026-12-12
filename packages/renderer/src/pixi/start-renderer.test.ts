import { describe, expect, it } from "vitest";
import type { BackendPreference } from "../renderer.ts";
import { BackendUnavailableError, type PixiApi, startRenderer } from "./start-renderer.ts";

interface Browser {
  readonly webgpu: boolean;
  readonly webgl: boolean;
  /** APIs whose renderer fails to start although the probe found them. */
  readonly failing?: readonly PixiApi[];
}

/** Starts a fake renderer and lists the APIs tried, in order. */
async function start(
  preference: BackendPreference,
  browser: Browser,
): Promise<{ api: PixiApi; tried: PixiApi[] }> {
  const tried: PixiApi[] = [];
  const api = await startRenderer(preference, {
    webgpuSupported: async () => browser.webgpu,
    webglSupported: () => browser.webgl,
    create: async (candidate) => {
      tried.push(candidate);
      if (browser.failing?.includes(candidate)) throw new Error(`${candidate} device lost`);
      return candidate;
    },
  });
  return { api, tried };
}

describe("startRenderer", () => {
  it("uses WebGPU first, and WebGL2 when WebGPU is missing", async () => {
    expect(await start("auto", { webgpu: true, webgl: true })).toEqual({
      api: "webgpu",
      tried: ["webgpu"],
    });
    expect(await start("auto", { webgpu: false, webgl: true })).toEqual({
      api: "webgl",
      tried: ["webgl"],
    });
  });

  it("falls back to WebGL2 when the WebGPU renderer fails to start", async () => {
    expect(await start("auto", { webgpu: true, webgl: true, failing: ["webgpu"] })).toEqual({
      api: "webgl",
      tried: ["webgpu", "webgl"],
    });
  });

  it("uses only the API forced, and says when it is missing", async () => {
    expect((await start("webgl2", { webgpu: true, webgl: true })).api).toBe("webgl");
    expect((await start("webgpu", { webgpu: true, webgl: true })).api).toBe("webgpu");
    await expect(start("webgpu", { webgpu: false, webgl: true })).rejects.toThrow(
      new BackendUnavailableError("WebGPU is not available in this browser"),
    );
    await expect(start("webgl2", { webgpu: true, webgl: false })).rejects.toThrow(
      "WebGL2 is not available in this browser",
    );
  });

  it("does not fall back when WebGPU is forced and fails to start", async () => {
    const failure = start("webgpu", { webgpu: true, webgl: true, failing: ["webgpu"] });
    await expect(failure).rejects.toBeInstanceOf(BackendUnavailableError);
    await expect(failure).rejects.toThrow("WebGPU did not start: webgpu device lost");
  });

  it("says when no API is available at all", async () => {
    await expect(start("auto", { webgpu: false, webgl: false })).rejects.toThrow(
      "Neither WebGPU nor WebGL2 is available in this browser",
    );
  });

  it("passes on a WebGL2 failure, which has nothing to fall back to", async () => {
    await expect(start("auto", { webgpu: false, webgl: true, failing: ["webgl"] })).rejects.toThrow(
      "webgl device lost",
    );
  });

  it("names the error and keeps its cause", async () => {
    const error = new BackendUnavailableError("missing", { cause: 1 });
    expect(error.name).toBe("BackendUnavailableError");
    expect(error.cause).toBe(1);
    await expect(
      startRenderer("webgpu", {
        webgpuSupported: async () => true,
        webglSupported: () => true,
        create: () => Promise.reject("lost"),
      }),
    ).rejects.toThrow("WebGPU did not start: lost");
  });
});
