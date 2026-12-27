/**
 * The PixiJS v8 backend (docs/adr/0013, docs/adr/0047): WebGPU first, WebGL2 as the
 * fallback, nothing older. This is the only code that imports PixiJS. Browser only.
 */
import type { GameData, ImageSettings } from "@fennec-wge/runtime";
// Pages with a strict Content Security Policy, such as the editor, forbid the functions PixiJS
// would write at run time: this replaces them (docs/adr/0070).
import "pixi.js/unsafe-eval";
import {
  autoDetectRenderer,
  Container,
  ImageSource,
  isWebGLSupported,
  isWebGPUSupported,
  type Renderer as PixiRenderer,
  Rectangle,
  Sprite,
  Text,
  Texture,
  TilingSprite,
  type WebGLRenderer,
} from "pixi.js";
import { cellRegion, gridSize, resolveFiltering } from "../images.ts";
import type {
  BackendName,
  BackendPreference,
  DrawnLabel,
  Frame,
  RenderBackend,
} from "../renderer.ts";
import type { ScreenFit } from "../screen.ts";
import { BackendUnavailableError, startRenderer } from "./start-renderer.ts";

/** What the PixiJS backend needs. */
export interface PixiBackendOptions {
  /**
   * The canvas to draw on. The backend positions it, so its parent should be positioned.
   * When WebGPU fails and WebGL2 takes over, a copy of the canvas takes its place.
   */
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
  /**
   * The same image for sprites that repeat it, made on first use. PixiJS makes the edges of its
   * source wrap, which would show on the sprites that do not repeat it.
   */
  repeated: LoadedImage | undefined;
}

/** What the stage shows for an item, and the last frame that drew it. */
type StageItem =
  | { readonly kind: "sprite"; readonly node: Sprite; drawn: number }
  | { readonly kind: "tiles"; readonly node: TilingSprite; drawn: number }
  | { readonly kind: "label"; readonly node: Text; drawn: number };

/** An image file decoded, with its settings, before any graphics API is chosen. */
interface DecodedImage {
  readonly path: string;
  readonly bitmap: ImageBitmap;
  readonly settings: ImageSettings;
}

/**
 * Creates the backend: loads every image of the project, then starts a graphics API and
 * sends the images to the GPU. With `auto`, a WebGPU renderer that cannot start or cannot
 * take the images gives way to WebGL2. Rejects with `BackendUnavailableError` when the API
 * asked for is missing or does not work, and with an `Error` naming the image when one
 * cannot be loaded or is smaller than its grid. On a failure, everything already made is
 * freed.
 */
export async function createPixiBackend(options: PixiBackendOptions): Promise<RenderBackend> {
  const { data } = options;
  const { settings } = data.manifest;
  const decoded = await loadImages(data, options.imageUrl);
  let canvas = options.canvas;
  let attempts = 0;
  try {
    const started = await startRenderer(options.preference ?? "auto", {
      webgpuSupported: () => isWebGPUSupported(),
      webglSupported: () => isWebGLSupported(),
      create: async (api) => {
        // A failed attempt may keep the canvas tied to its API: the next one gets a fresh
        // canvas, in the same place in the page.
        if (attempts++ > 0) canvas = replaceCanvas(canvas);
        return startWithImages(canvas, api, settings, decoded);
      },
    });
    return new PixiBackend(started.renderer, canvas, started.images);
  } catch (error) {
    for (const image of decoded) image.bitmap.close();
    throw error;
  }
}

/**
 * Fetches and decodes every image, and checks it is large enough for its grid. Every load
 * runs to its end, so that nothing is left loading after a failure.
 */
async function loadImages(
  data: GameData,
  imageUrl: (path: string) => string,
): Promise<DecodedImage[]> {
  const results = await Promise.allSettled(
    data.images.map(async (image): Promise<DecodedImage> => {
      const bitmap = await loadImage(image.path, imageUrl(image.path));
      if (image.settings.grid !== null) {
        const needed = gridSize(image.settings.grid);
        if (bitmap.width < needed.width || bitmap.height < needed.height) {
          bitmap.close();
          throw new Error(
            `The grid of ${image.path} needs ${needed.width}×${needed.height} pixels, but the image is ${bitmap.width}×${bitmap.height}. Fix its settings in ${image.path}.json`,
          );
        }
      }
      return { path: image.path, bitmap, settings: image.settings };
    }),
  );
  const decoded: DecodedImage[] = [];
  let failure: PromiseRejectedResult | undefined;
  for (const result of results) {
    if (result.status === "fulfilled") decoded.push(result.value);
    else failure ??= result;
  }
  if (failure !== undefined) {
    for (const image of decoded) image.bitmap.close();
    throw failure.reason;
  }
  return decoded;
}

/**
 * Starts a renderer and sends every image to the GPU at once, so that an API that cannot
 * take them fails here, where another can be tried, rather than at the first frame.
 */
async function startWithImages(
  canvas: HTMLCanvasElement,
  api: "webgpu" | "webgl",
  settings: GameData["manifest"]["settings"],
  decoded: readonly DecodedImage[],
): Promise<{ renderer: PixiRenderer; images: Map<string, LoadedImage> }> {
  const renderer = await createRenderer(canvas, api, settings);
  const images = new Map<string, LoadedImage>();
  try {
    for (const { path, bitmap, settings: imageSettings } of decoded) {
      const filtering = resolveFiltering(imageSettings.filtering, settings.textureFiltering);
      const image = toLoaded(bitmap, filtering === "pixel" ? "nearest" : "linear", imageSettings);
      images.set(path, image);
      renderer.texture.initSource(image.source);
    }
  } catch (error) {
    for (const image of images.values()) freeTextures(image);
    renderer.destroy();
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`The images could not be sent to the GPU: ${reason}`, { cause: error });
  }
  return { renderer, images };
}

/** Makes a source of its own for a bitmap, and no texture yet. */
function toLoaded(
  bitmap: ImageBitmap,
  scaleMode: "nearest" | "linear",
  settings: ImageSettings,
): LoadedImage {
  const source = new ImageSource({ resource: bitmap, scaleMode });
  return { bitmap, source, settings, whole: undefined, cells: [], repeated: undefined };
}

/** Puts a new canvas, with the same attributes, in place of one. */
function replaceCanvas(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const fresh = canvas.cloneNode(false) as HTMLCanvasElement;
  canvas.replaceWith(fresh);
  return fresh;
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

/** Frees an image's textures and source, but keeps its bitmap for another renderer. */
function freeTextures(image: LoadedImage): void {
  if (image.repeated !== undefined) freeTextures(image.repeated);
  image.whole?.destroy();
  for (const texture of image.cells) texture?.destroy();
  image.source.destroy();
}

function freeImage(image: LoadedImage): void {
  freeTextures(image);
  image.bitmap.close();
}

/** Changes a text only where its label changed: PixiJS draws it again on each change. */
function updateText(text: Text, label: DrawnLabel): void {
  if (text.text !== label.text) text.text = label.text;
  const { style } = text;
  if (style.fontSize !== label.size) style.fontSize = label.size;
  if (style.fill !== label.color) style.fill = label.color;
}

class PixiBackend implements RenderBackend {
  readonly name: BackendName;
  private readonly stage = new Container();
  private readonly items = new Map<number, StageItem>();
  /** This frame's sprites and texts, from back to front: kept to spare an array per frame. */
  private readonly ordered: StageItem["node"][] = [];
  /**
   * Device pixels per game pixel: texts are drawn at this resolution, so the stage's scale
   * does not blur them.
   */
  private textResolution = 1;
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
    this.textResolution = fit.scale * fit.devicePixelRatio;
    for (const item of this.items.values()) {
      if (item.kind === "label") item.node.resolution = this.textResolution;
    }
    this.canvas.style.position = "absolute";
    this.canvas.style.left = `${fit.left}px`;
    this.canvas.style.top = `${fit.top}px`;
  }

  draw(frame: Frame): void {
    if (this.destroyed) return;
    const drawn = ++this.frames;
    const { ordered, items, stage } = this;
    ordered.length = 0;
    for (const item of frame.items) {
      let known = items.get(item.entity);
      const kind = item.kind === "sprite" && item.size?.repeat === true ? "tiles" : item.kind;
      if (known !== undefined && known.kind !== kind) {
        known.node.destroy();
        items.delete(item.entity);
        known = undefined;
      }
      if (item.kind === "label") {
        if (known === undefined) {
          known = { kind: "label", node: this.createText(item), drawn };
          items.set(item.entity, known);
        }
        known.drawn = drawn;
        const text = known.node as Text;
        updateText(text, item);
        text.x = item.x;
        text.y = item.y;
        ordered.push(text);
        continue;
      }
      if (known === undefined) {
        known =
          kind === "tiles"
            ? { kind, node: new TilingSprite(), drawn }
            : { kind: "sprite", node: new Sprite(), drawn };
        items.set(item.entity, known);
      }
      known.drawn = drawn;
      const sprite = known.node as Sprite | TilingSprite;
      const texture = this.texture(item.image, item.cell, known.kind === "tiles");
      sprite.texture = texture;
      const { width, height } = item.size ?? texture;
      let scaleX = 1;
      if (known.kind === "tiles") {
        const { node } = known;
        if (node.width !== width || node.height !== height) node.setSize(width, height);
      } else {
        scaleX = width / texture.width;
        sprite.scale.y = height / texture.height;
      }
      sprite.scale.x = item.flipX ? -scaleX : scaleX;
      sprite.x = item.flipX ? item.x + width : item.x;
      sprite.y = item.y;
      ordered.push(sprite);
    }
    // Gone items leave first: left in place, each one would shift every later item, and
    // the ordering below would move them all.
    if (items.size !== ordered.length) {
      for (const [entity, known] of items) {
        if (known.drawn === drawn) continue;
        known.node.destroy();
        items.delete(entity);
      }
    }
    for (let index = 0; index < ordered.length; index++) {
      const node = ordered[index] as StageItem["node"];
      if (stage.children[index] !== node) stage.addChildAt(node, index);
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

  /** A text in the browser's sans-serif font (docs/adr/0058). */
  private createText(label: DrawnLabel): Text {
    const text = new Text({
      text: label.text,
      style: { fontFamily: "sans-serif", fontSize: label.size, fill: label.color },
    });
    text.resolution = this.textResolution;
    return text;
  }

  /** The texture of an image or one of its cells, made once; another one to repeat it. */
  private texture(path: string, cell: number | null, repeats: boolean): Texture {
    const loaded = this.images.get(path);
    if (loaded === undefined) throw new Error(`The image ${path} is not part of the project`);
    if (repeats) {
      const { bitmap, source, settings } = loaded;
      loaded.repeated ??= toLoaded(bitmap, source.scaleMode as "nearest" | "linear", settings);
    }
    const image = repeats ? (loaded.repeated as LoadedImage) : loaded;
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
