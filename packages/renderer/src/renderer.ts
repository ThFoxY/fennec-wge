/**
 * The Fennec renderer (docs/adr/0046): reads the game state after each tick, and draws
 * frames between the last two states through a backend. It never changes the game.
 */
import {
  Camera,
  type Entity,
  type Game,
  type GameData,
  Label,
  Position,
  Scene,
  SceneInstance,
  Size,
  Sprite,
  sceneEntity,
} from "@fennec-wge/runtime";
import { fitScreen, type ScreenFit } from "./screen.ts";

/** The size a sprite fills when it is not its picture's (docs/adr/0071), in game pixels. */
export interface DrawnSize {
  readonly width: number;
  readonly height: number;
  /** True to repeat the picture from the top-left corner, false to stretch it. */
  readonly repeat: boolean;
}

/** A sprite to draw, at its place on the screen, in game pixels. */
export interface DrawnSprite {
  readonly kind: "sprite";
  readonly entity: Entity;
  readonly image: string;
  readonly cell: number | null;
  readonly flipX: boolean;
  /** None for the picture's own size. */
  readonly size?: DrawnSize;
  /** Top-left corner on the screen, in game pixels. */
  readonly x: number;
  readonly y: number;
}

/** A text to draw, at its place on the screen, in game pixels (docs/adr/0058). */
export interface DrawnLabel {
  readonly kind: "label";
  readonly entity: Entity;
  readonly text: string;
  /** Font size, in game pixels. */
  readonly size: number;
  /** `#rrggbb`. */
  readonly color: string;
  /** Top-left corner on the screen, in game pixels. */
  readonly x: number;
  readonly y: number;
}

/** A sprite or a text to draw. */
export type DrawnItem = DrawnSprite | DrawnLabel;

/** Everything to draw in one frame. */
export interface Frame {
  /** Color behind everything, `#rrggbb`: the scene's background. */
  readonly background: string;
  /** Sprites and texts from back to front: by layer, then by creation order. */
  readonly items: readonly DrawnItem[];
}

/** The graphics API a backend uses. */
export type BackendName = "webgpu" | "webgl2";

/** Which graphics API to use: WebGPU, WebGL2, or the best one available (docs/adr/0047). */
export type BackendPreference = "auto" | BackendName;

/**
 * What draws frames on a screen. The PixiJS backend is one; tests use a fake one. Others,
 * including 3D ones, can come later (docs/adr/0019).
 */
export interface RenderBackend {
  /** The graphics API actually in use. */
  readonly name: BackendName;
  /** Moves and resizes the screen. */
  resize(fit: ScreenFit): void;
  draw(frame: Frame): void;
  /** Frees the GPU resources. The backend draws nothing more. */
  destroy(): void;
}

/** What a renderer needs. */
export interface RendererOptions {
  readonly game: Game;
  /** The game's project, for its resolution and filtering. */
  readonly data: GameData;
  readonly backend: RenderBackend;
}

interface Point {
  x: number;
  y: number;
}

/**
 * What a tick left of one drawn entity: a sprite, or a text with the label fields. Reused
 * from tick to tick, to spare allocations.
 */
interface Captured {
  x: number;
  y: number;
  kind: "sprite" | "label";
  image: string;
  cell: number | null;
  flipX: boolean;
  /** The size a sprite fills, copied: undefined for its picture's. */
  fill: DrawnSize | undefined;
  text: string;
  size: number;
  color: string;
  layer: number;
  /** The capture that last saw the entity: older entries are gone and get dropped. */
  seen: number;
}

interface Snapshot {
  readonly entities: Map<Entity, Captured>;
  /** Entities in creation order, as `World.each` gives them. */
  readonly order: Entity[];
  camera: Point | undefined;
}

/** Draws a game. Call `capture` after each tick and `draw` once per frame. */
export class Renderer {
  private readonly game: Game;
  private readonly backend: RenderBackend;
  private readonly width: number;
  private readonly height: number;
  private readonly pixel: boolean;
  private previous: Snapshot = { entities: new Map(), order: [], camera: undefined };
  private current: Snapshot = { entities: new Map(), order: [], camera: undefined };
  private captures = 0;
  /** Sprites per layer, then where each layer starts: kept to spare an array per frame. */
  private readonly layerStarts: number[] = [];

  constructor(options: RendererOptions) {
    this.game = options.game;
    this.backend = options.backend;
    const { settings } = options.data.manifest;
    this.width = settings.width;
    this.height = settings.height;
    this.pixel = settings.textureFiltering === "pixel";
    this.capture();
    this.capture();
  }

  /** The graphics API in use. */
  get backendName(): BackendName {
    return this.backend.name;
  }

  /**
   * Keeps the state of the tick just run; the state before it becomes the previous one.
   * `draw` shows only captured states, so a change made after the last capture shows at
   * the next one.
   */
  capture(): void {
    const next = this.previous;
    this.previous = this.current;
    this.current = next;
    const seen = ++this.captures;
    const { entities, order } = next;
    order.length = 0;
    const { world } = this.game;
    // An entity with a sprite shows it; one with a label and no sprite shows its text.
    world.each([Position], (entity, position) => {
      const sprite = world.get(entity, Sprite);
      const label = sprite === undefined ? world.get(entity, Label) : undefined;
      if (sprite === undefined && label === undefined) return;
      const layer = world.get(entity, SceneInstance)?.layer ?? 0;
      if (!Number.isInteger(layer) || layer < 0) {
        throw new RangeError(`Entity ${entity} is on layer ${layer}: a layer is an index from 0`);
      }
      let known = entities.get(entity);
      if (known === undefined) {
        known = {
          x: 0,
          y: 0,
          kind: "sprite",
          image: "",
          cell: null,
          flipX: false,
          fill: undefined,
          text: "",
          size: 0,
          color: "",
          layer,
          seen,
        };
        entities.set(entity, known);
      }
      known.x = position.x;
      known.y = position.y;
      if (sprite !== undefined) {
        known.kind = "sprite";
        known.image = sprite.image;
        known.cell = sprite.cell;
        known.flipX = sprite.flipX;
        const size = world.get(entity, Size);
        known.fill = size === undefined ? undefined : { ...size };
      } else if (label !== undefined) {
        known.kind = "label";
        known.text = label.text;
        known.size = label.size;
        known.color = label.color;
      }
      known.layer = layer;
      known.seen = seen;
      order.push(entity);
    });
    if (entities.size !== order.length) {
      for (const [entity, captured] of entities) {
        if (captured.seen !== seen) entities.delete(entity);
      }
    }
    const scene = sceneEntity(world);
    const camera = scene === undefined ? undefined : world.get(scene, Camera);
    next.camera = camera === undefined ? undefined : { x: camera.x, y: camera.y };
  }

  /**
   * Draws the game between the previous and the last tick: `alpha` 0 draws the previous
   * state, 1 the last one. In pixel mode, sprites and texts land on whole game pixels.
   * Layers fixed to the screen do not follow the camera.
   */
  draw(alpha: number): Frame {
    const amount = Math.min(Math.max(alpha, 0), 1);
    const { world } = this.game;
    const sceneId = sceneEntity(world);
    const scene = sceneId === undefined ? undefined : world.get(sceneId, Scene);
    const sceneWidth = scene?.width ?? this.width;
    const sceneHeight = scene?.height ?? this.height;
    const following = scene?.layersFollowCamera;
    const pixel = this.pixel;
    const from = this.previous.camera;
    const to = this.current.camera ?? from;
    const cameraX = to === undefined ? this.width / 2 : mix(from?.x ?? to.x, to.x, amount);
    const cameraY = to === undefined ? this.height / 2 : mix(from?.y ?? to.y, to.y, amount);
    const left = snap(viewStart(cameraX, this.width, sceneWidth), pixel);
    const top = snap(viewStart(cameraY, this.height, sceneHeight), pixel);

    // Counting sort by layer: stable, so equal layers keep creation order, with no compare.
    const { entities, order } = this.current;
    const previous = this.previous.entities;
    const starts = this.layerStarts;
    starts.length = 0;
    for (const entity of order) {
      const layer = (entities.get(entity) as Captured).layer;
      while (starts.length <= layer) starts.push(0);
      starts[layer] = (starts[layer] as number) + 1;
    }
    let offset = 0;
    for (let layer = 0; layer < starts.length; layer++) {
      const count = starts[layer] as number;
      starts[layer] = offset;
      offset += count;
    }
    const items = new Array<DrawnItem>(order.length);
    for (const entity of order) {
      const now = entities.get(entity) as Captured;
      const before = previous.get(entity);
      const x = before === undefined ? now.x : mix(before.x, now.x, amount);
      const y = before === undefined ? now.y : mix(before.y, now.y, amount);
      const slot = starts[now.layer] as number;
      starts[now.layer] = slot + 1;
      const fixed = following?.[now.layer] === false;
      const screenX = snap(x, pixel) - (fixed ? 0 : left);
      const screenY = snap(y, pixel) - (fixed ? 0 : top);
      items[slot] =
        now.kind === "sprite"
          ? {
              kind: "sprite",
              entity,
              image: now.image,
              cell: now.cell,
              flipX: now.flipX,
              ...(now.fill === undefined ? undefined : { size: now.fill }),
              x: screenX,
              y: screenY,
            }
          : {
              kind: "label",
              entity,
              text: now.text,
              size: now.size,
              color: now.color,
              x: screenX,
              y: screenY,
            };
    }
    const frame: Frame = { background: scene?.backgroundColor ?? "#000000", items };
    this.backend.draw(frame);
    return frame;
  }

  /** Fits the screen into the space available, in CSS pixels, and returns where it went. */
  resize(availableWidth: number, availableHeight: number, devicePixelRatio: number): ScreenFit {
    const fit = fitScreen({
      gameWidth: this.width,
      gameHeight: this.height,
      availableWidth,
      availableHeight,
      devicePixelRatio,
      pixel: this.pixel,
    });
    this.backend.resize(fit);
    return fit;
  }

  /** Frees the backend. */
  destroy(): void {
    this.backend.destroy();
  }
}

function mix(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

/** Rounds to a whole game pixel in pixel mode. */
function snap(value: number, pixel: boolean): number {
  return pixel ? Math.round(value) : value;
}

/**
 * Where the screen starts in the scene, along one axis: centered on the camera, kept inside
 * the scene. A scene smaller than the screen is centered on it.
 */
export function viewStart(camera: number, screen: number, scene: number): number {
  if (scene <= screen) return (scene - screen) / 2;
  return Math.min(Math.max(camera - screen / 2, 0), scene - screen);
}
