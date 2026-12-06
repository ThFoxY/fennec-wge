/**
 * The PixiJS v8 backend (docs/adr/0013, docs/adr/0047): WebGPU first, WebGL2 as the
 * fallback, nothing older. This is the only code that imports PixiJS. Browser only.
 */
import type { GameData, ImageSettings } from "@fennec-wge/runtime";
import {
  autoDetectRenderer,
  Container,
  ImageSource,
  isWebGLSupported,
  isWebGPUSupported,
  type Renderer as PixiRenderer,
  Rectangle,
  Sprite,
  Texture,
  type WebGLRenderer,
} from "pixi.js";
import { cellRegion, gridSize, resolveFiltering } from "../images.ts";
import type { BackendName, BackendPreference, Frame, RenderBackend } from "../renderer.ts";
import type { ScreenFit } from "../screen.ts";
import { BackendUnavailableError, startRenderer } from "./start-renderer.ts";

/** What the PixiJS backend needs. */
export interface PixiBackendOptions {
  /** The canvas to draw on. The backend positions it, so its parent should be positioned. */
  readonly canvas: HTMLCanvasElement;
  /** The game's project: its resolution, its filtering and its images. */
  readonly data: GameData;
  /** Gives the URL of an image from its project path. */
  readonly imageUrl: (path: string) => string;
  /** Which graphics API to use; `auto`, WebGPU then WebGL2, by default. */
  readonly preference?: BackendPreference;
}

/** An image ready to draw, with its textures made on first use. */
interface LoadedImage {
  readonly bitmap: ImageBitmap;
  readonly source: ImageSource;
  readonly settings: ImageSettings;
  /** The whole image. */
  whole: Texture | undefined;
  /** Grid cells by index: an array, so a frame builds no key per sprite. */
  readonly cells: (Texture | undefined)[];
}

/** A sprite on the stage, and the last frame that drew it. */
interface StageSprite {
  readonly sprite: Sprite;
  drawn: number;
}

/**
 * Creates the backend: picks the graphics API, then loads every image of the project.
 * Rejects with `BackendUnavailableError` when the API asked for is missing, and with an
 * `Error` naming the image when one cannot be loaded or is smaller than its grid. On a
 * failure, everything already made is freed.
 */
export async function createPixiBackend(options: PixiBackendOptions): Promise<RenderBackend> {
  const { canvas, data } = options;
  const { settings } = data.manifest;
  const renderer = await startRenderer(options.preference ?? "auto", {
    webgpuSupported: () => isWebGPUSupported(),
    webglSupported: () => isWebGLSupported(),
    create: (api) => createRenderer(canvas, api, settings),
  });
  // Every load runs to its end, so that nothing is left loading after a failure.
  const results = await Promise.allSettled(
    data.images.map(async (image): Promise<[string, LoadedImage]> => {
      const filtering = resolveFiltering(image.settings.filtering, settings.textureFiltering);
      const bitmap = await loadImage(image.path, options.imageUrl(image.path));
      if (image.settings.grid !== null) {
        const needed = gridSize(image.settings.grid);
        if (bitmap.width < needed.width || bitmap.height < needed.height) {
          bitmap.close();
          throw new Error(
            `The grid of ${image.path} needs ${needed.width}×${needed.height} pixels, but the image is ${bitmap.width}×${bitmap.height}. Fix its settings in ${image.path}.json`,
          );
        }
      }
      const source = new ImageSource({
        resource: bitmap,
        scaleMode: filtering === "pixel" ? "nearest" : "linear",
      });
      return [
        image.path,
        { bitmap, source, settings: image.settings, whole: undefined, cells: [] },
      ];
    }),
  );
  const images = new Map<string, LoadedImage>();
  let failure: PromiseRejectedResult | undefined;
  for (const result of results) {
    if (result.status === "fulfilled") images.set(...result.value);
    else failure ??= result;
  }
  if (failure !== undefined) {
    for (const image of images.values()) freeImage(image);
    renderer.destroy();
    throw failure.reason;
  }
  return new PixiBackend(renderer, canvas, images);
}

async function createRenderer(
  canvas: HTMLCanvasElement,
  api: "webgpu" | "webgl",
  settings: GameData["manifest"]["settings"],
): Promise<PixiRenderer> {
  const renderer = await autoDetectRenderer({
    canvas,
    preference: [api],
    webgl: { preferWebGLVersion: 2 },
    width: settings.width,
    height: settings.height,
    antialias: false,
    autoDensity: true,
    roundPixels: settings.textureFiltering === "pixel",
    // No events, accessibility or DOM extensions: the game reads input through its host,
    // and the events system would run a second frame loop.
    skipExtensionImports: true,
  });
  if (renderer.name === "webgl" && (renderer as WebGLRenderer).context.webGLVersion !== 2) {
    renderer.destroy();
    throw new BackendUnavailableError("WebGL2 is not available in this browser");
  }
  return renderer;
}

async function loadImage(path: string, url: string): Promise<ImageBitmap> {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`the server answered ${response.status}`);
    return await createImageBitmap(await response.blob());
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Cannot load the image ${path}: ${reason}`, { cause: error });
  }
}

function freeImage(image: LoadedImage): void {
  image.whole?.destroy();
  for (const texture of image.cells) texture?.destroy();
  image.source.destroy();
  image.bitmap.close();
}

class PixiBackend implements RenderBackend {
  readonly name: BackendName;
  private readonly stage = new Container();
  private readonly sprites = new Map<number, StageSprite>();
  /** This frame's sprites, from back to front: kept to spare an array per frame. */
  private readonly ordered: Sprite[] = [];
  private readonly renderer: PixiRenderer;
  private readonly canvas: HTMLCanvasElement;
  private readonly images: ReadonlyMap<string, LoadedImage>;
  private frames = 0;
  private background = "";
  private destroyed = false;

  constructor(
    renderer: PixiRenderer,
    canvas: HTMLCanvasElement,
    images: ReadonlyMap<string, LoadedImage>,
  ) {
    this.renderer = renderer;
    this.canvas = canvas;
    this.images = images;
    this.name = renderer.name === "webgpu" ? "webgpu" : "webgl2";
  }

  resize(fit: ScreenFit): void {
    if (this.destroyed) return;
    // The density `fitScreen` used, so that pixel mode keeps whole device pixels.
    this.renderer.resize(fit.width, fit.height, fit.devicePixelRatio);
    this.stage.scale.set(fit.scale);
    this.canvas.style.position = "absolute";
    this.canvas.style.left = `${fit.left}px`;
    this.canvas.style.top = `${fit.top}px`;
  }

  draw(frame: Frame): void {
    if (this.destroyed) return;
    const drawn = ++this.frames;
    const { ordered, sprites, stage } = this;
    ordered.length = 0;
    for (const item of frame.sprites) {
      let known = sprites.get(item.entity);
      if (known === undefined) {
        known = { sprite: new Sprite(), drawn };
        sprites.set(item.entity, known);
      }
      known.drawn = drawn;
      const { sprite } = known;
      const texture = this.texture(item.image, item.cell);
      sprite.texture = texture;
      sprite.scale.x = item.flipX ? -1 : 1;
      sprite.x = item.flipX ? item.x + texture.width : item.x;
      sprite.y = item.y;
      ordered.push(sprite);
    }
    // Gone sprites leave first: left in place, each one would shift every later sprite,
    // and the ordering below would move them all.
    if (sprites.size !== ordered.length) {
      for (const [entity, known] of sprites) {
        if (known.drawn === drawn) continue;
        known.sprite.destroy();
        sprites.delete(entity);
      }
    }
    for (let index = 0; index < ordered.length; index++) {
      const sprite = ordered[index] as Sprite;
      if (stage.children[index] !== sprite) stage.addChildAt(sprite, index);
    }
    if (frame.background !== this.background) {
      this.background = frame.background;
      this.renderer.background.color = frame.background;
    }
    this.renderer.render(stage);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stage.destroy({ children: true });
    for (const image of this.images.values()) freeImage(image);
    this.renderer.destroy();
  }

  /** The texture of an image or one of its cells, made once. */
  private texture(path: string, cell: number | null): Texture {
    const image = this.images.get(path);
    if (image === undefined) throw new Error(`The image ${path} is not part of the project`);
    const { grid } = image.settings;
    if (grid === null || cell === null) {
      image.whole ??= new Texture({ source: image.source });
      return image.whole;
    }
    const known = image.cells[cell];
    if (known !== undefined) return known;
    const region = cellRegion(grid, cell);
    const texture = new Texture({
      source: image.source,
      frame: new Rectangle(region.x, region.y, region.width, region.height),
    });
    image.cells[cell] = texture;
    return texture;
  }
}
