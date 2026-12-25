/**
 * Draws a scene with the game's renderer (docs/adr/0070), loaded only when a scene opens. It
 * keeps one canvas at a time: new images need a new backend, which takes its place once ready.
 */
import type { Project } from "@fennec-wge/format";
import type { Frame, RenderBackend } from "@fennec-wge/renderer";
import { checkImagePixels, type Size, type View } from "./scene-view.ts";

/** A place in the page where a scene is drawn. */
export interface SceneCanvas {
  /**
   * Loads the project's images. Rejects when they cannot be drawn here; gives false when a
   * later load, or the end of the canvas, took its place.
   */
  load(project: Project, images: ReadonlyMap<string, Blob>): Promise<boolean>;
  /** Shows a frame, now or as soon as the images are loaded. */
  show(frame: Frame, view: View, screen: Size): void;
  destroy(): void;
}

export function createSceneCanvas(host: HTMLElement): SceneCanvas {
  let current: { readonly backend: RenderBackend; readonly holder: HTMLElement } | undefined;
  let last: { frame: Frame; view: View; screen: Size } | undefined;
  let loads = 0;
  /** Until its images are loaded, a frame may show some the backend does not have. */
  let loading = false;

  const draw = () => {
    if (loading || current === undefined || last === undefined) return;
    const { frame, view, screen } = last;
    current.backend.resize({
      left: 0,
      top: 0,
      ...screen,
      scale: view.zoom,
      devicePixelRatio: window.devicePixelRatio,
    });
    current.backend.draw(frame);
  };
  const clear = () => {
    current?.backend.destroy();
    current?.holder.remove();
    current = undefined;
  };

  return {
    async load(project, images) {
      const load = ++loads;
      loading = true;
      const { createPixiBackend } = await import("@fennec-wge/renderer/pixi");
      if (load !== loads) return false;
      // The backend may replace its canvas: this element keeps its place.
      const holder = document.createElement("div");
      const canvas = holder.appendChild(document.createElement("canvas"));
      host.append(holder);
      const urls = new Map([...images].map(([path, blob]) => [path, URL.createObjectURL(blob)]));
      try {
        checkImagePixels(project.images);
        const imageUrl = (path: string) => urls.get(path) ?? "";
        const backend = await createPixiBackend({ canvas, data: project, imageUrl });
        if (load !== loads) {
          backend.destroy();
          holder.remove();
          return false;
        }
        clear();
        current = { backend, holder };
        loading = false;
        draw();
        return true;
      } catch (error) {
        holder.remove();
        if (load !== loads) return false;
        // What the old backend shows is out of date.
        clear();
        throw error;
      } finally {
        for (const url of urls.values()) URL.revokeObjectURL(url);
      }
    },
    show(frame, view, screen) {
      last = { frame, view, screen };
      draw();
    },
    destroy() {
      loads++;
      clear();
    },
  };
}
