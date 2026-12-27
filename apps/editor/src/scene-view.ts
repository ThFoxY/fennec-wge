/**
 * What the scene editor shows and where (docs/adr/0070): how each object looks, which part of
 * the scene is on screen, and which instance is under the pointer. No DOM, no drawing.
 */
import { type Instance, MAX_SIZE, type Project, type ProjectScene } from "@fennec-wge/format";
import { CORE_OBJECT_TYPES } from "@fennec-wge/plugins-core";
import { cellRegion, type DrawnItem, type Frame } from "@fennec-wge/renderer";
import { Label, type Rectangle, Sprite, World } from "@fennec-wge/runtime";
import type { Point } from "./scene-edits.ts";

/** Width and height, in pixels. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** How the instances of an object look when the scene starts. */
export type Look = Size &
  (
    | {
        readonly kind: "sprite";
        readonly image: string;
        readonly cell: number | null;
        readonly flipX: boolean;
        /** How the picture fills an instance's own size; none when it cannot have one. */
        readonly resize: "repeat" | "stretch" | undefined;
      }
    | {
        readonly kind: "label";
        readonly text: string;
        readonly size: number;
        readonly color: string;
      }
    /** An object of a plugin the editor does not have: a box stands for it. */
    | { readonly kind: "unknown" }
  );

/**
 * Most pixels of a project's images, all together: decoded, they take about 8 bytes each. A
 * file of a few KB can hold a picture of gigabytes.
 */
const MAX_IMAGE_PIXELS = 100_000_000;

/** Throws when the images of a project would take too much memory to draw. */
export function checkImagePixels(images: Project["images"]): void {
  let pixels = 0;
  for (const { path, width, height } of images) {
    if (width === undefined || height === undefined) {
      throw new Error(`The size of ${path} is not known, so it may be too large to draw`);
    }
    pixels += width * height;
    if (pixels > MAX_IMAGE_PIXELS) {
      const most = MAX_IMAGE_PIXELS / 1_000_000;
      throw new Error(
        `The images are too large to draw: more than ${most} million pixels all together, reached at ${path}`,
      );
    }
  }
}

/** Measures a text in the font the game uses. */
export type MeasureText = (text: string, fontSize: number) => Size;

/** Side of the box that stands for an object that shows nothing, in pixels. */
const BOX = 32;

/** Smallest side of the area that selects an instance, such as an empty text. */
const MIN_SIDE = 8;

/**
 * How each object looks, by ID. Its plugin makes one instance, in a world of its own, and
 * this reads what it would draw: the same code as in the game.
 */
export function objectLooks(project: Project, measure: MeasureText): Map<string, Look> {
  const images = new Map(project.images.map((image) => [image.path, image]));
  const context = { images: new Map(project.images.map(({ path, settings }) => [path, settings])) };
  return new Map(
    project.objects.map((object): [string, Look] => {
      const box: Look = { kind: "unknown", width: BOX, height: BOX };
      const type = CORE_OBJECT_TYPES.find((candidate) => candidate.type === object.type);
      const parsed = type?.parse(object.properties, context);
      if (type === undefined || !parsed?.ok) return [object.id, box];
      const world = new World();
      const entity = world.create();
      type.create(world, entity, parsed.properties);
      const sprite = world.get(entity, Sprite);
      if (sprite !== undefined) {
        const image = images.get(sprite.image);
        const grid = image?.settings.grid ?? null;
        const { width = BOX, height = BOX } =
          grid === null ? (image ?? {}) : cellRegion(grid, sprite.cell ?? 0);
        return [object.id, { kind: "sprite", ...sprite, resize: type.resize, width, height }];
      }
      const label = world.get(entity, Label);
      if (label === undefined) return [object.id, box];
      const { width, height } = measure(label.text, label.size);
      return [
        object.id,
        {
          kind: "label",
          ...label,
          width: Math.max(width, MIN_SIDE),
          height: Math.max(height, MIN_SIDE),
        },
      ];
    }),
  );
}

/** The part of a scene on screen: the scene pixel at its top-left corner, and the scale. */
export interface View extends Point {
  /** Screen pixels per scene pixel. */
  readonly zoom: number;
}

const MIN_ZOOM = 1 / 32;
// shortcut: the backend draws texts at this scale; closer, a long one would not fit in a GPU texture.
const MAX_ZOOM = 8;

/** Shows a whole scene, centered, with a margin. */
export function fitView(scene: Size, screen: Size): View {
  const largest = Math.min(screen.width / scene.width, screen.height / scene.height) * 0.95;
  const zoom = Math.min(Math.max(largest, MIN_ZOOM), MAX_ZOOM);
  return {
    zoom,
    x: (scene.width - screen.width / zoom) / 2,
    y: (scene.height - screen.height / zoom) / 2,
  };
}

/** Zooms by a factor, keeping the scene pixel under a point of the screen where it is. */
export function zoomAt(view: View, at: Point, factor: number): View {
  const zoom = Math.min(Math.max(view.zoom * factor, MIN_ZOOM), MAX_ZOOM);
  const point = toScene(view, at);
  return { zoom, x: point.x - at.x / zoom, y: point.y - at.y / zoom };
}

/** The place in the scene of a point of the screen. */
export function toScene(view: View, at: Point): Point {
  return { x: view.x + at.x / view.zoom, y: view.y + at.y / view.zoom };
}

/** The nearest multiple of a grid step, a whole number of pixels from 1. */
export function snap(value: number, step: number): number {
  // Adding 0 turns -0, which the format does not write, into 0.
  return Math.round(value / step) * step + 0;
}

/**
 * A rectangle after a drag of one of its edges or corners: `edge` is -1, 0 or 1 across and
 * down. The edge dragged lands on the grid; the one opposite stays.
 */
export function resized(from: Rectangle, edge: Point, by: Point, step: number): Rectangle {
  const [x, width] = resizedSide(from.x, from.width, edge.x, by.x, step);
  const [y, height] = resizedSide(from.y, from.height, edge.y, by.y, step);
  return { x, y, width, height };
}

/** Where one side of a resized rectangle starts, and its length: a whole number from 1. */
function resizedSide(
  start: number,
  length: number,
  edge: number,
  by: number,
  step: number,
): [start: number, length: number] {
  if (edge === 0) return [start, length];
  const end = start + length;
  const wanted = edge > 0 ? snap(end + by, step) - start : end - snap(start + by, step);
  const side = clampSide(wanted);
  return [edge > 0 ? start : end - side, side];
}

/** The nearest size an instance may have, in pixels. */
export function clampSide(value: number): number {
  return Math.min(Math.max(Math.round(value), 1), MAX_SIZE);
}

/** An instance on screen: `at` is where it is shown, which a drag changes before it ends. */
export interface PlacedInstance {
  readonly instance: Instance;
  readonly look: Look;
  readonly at: Rectangle;
}

/** The instances of a scene from back to front, as the game draws them. */
export function placeInstances(
  scene: ProjectScene,
  looks: ReadonlyMap<string, Look>,
  moved: ReadonlyMap<string, Partial<Rectangle>> = new Map(),
): PlacedInstance[] {
  const byLayer = new Map<string, PlacedInstance[]>(
    scene.definition.layers.map(({ id }) => [id, []]),
  );
  for (const instance of scene.instances) {
    const look = looks.get(instance.objectId);
    if (look === undefined) continue;
    const { x, y, ...own } = { ...instance, ...moved.get(instance.id) };
    // A text ignores a size, as in the game; an object the editor does not know may use it.
    const { width = look.width, height = look.height } =
      look.kind === "unknown" || (look.kind === "sprite" && look.resize !== undefined) ? own : look;
    const at = { x, y, width, height };
    byLayer.get(instance.layerId)?.push({ instance, look, at });
  }
  return [...byLayer.values()].flat();
}

/** The front instance of a layer at a place in the scene. */
export function instanceAt(
  placed: readonly PlacedInstance[],
  layerId: string,
  { x, y }: Point,
): PlacedInstance | undefined {
  return placed.findLast(
    ({ instance, at }) =>
      instance.layerId === layerId &&
      x >= at.x &&
      x < at.x + at.width &&
      y >= at.y &&
      y < at.y + at.height,
  );
}

/** What the renderer's backend draws for a view of a scene. */
export function sceneFrame(
  scene: ProjectScene,
  placed: readonly PlacedInstance[],
  view: View,
): Frame {
  const items: DrawnItem[] = [];
  // The backend keeps what it made for a number: the place in the list, as nothing here
  // needs it to follow an instance.
  for (const [entity, { look, at }] of placed.entries()) {
    const place = { entity, x: at.x - view.x, y: at.y - view.y };
    if (look.kind === "sprite") {
      const { image, cell, flipX } = look;
      const size = { width: at.width, height: at.height, repeat: look.resize === "repeat" };
      const own = size.width !== look.width || size.height !== look.height;
      items.push({ kind: "sprite", image, cell, flipX, ...(own ? { size } : {}), ...place });
    } else if (look.kind === "label") {
      const { text, size, color } = look;
      items.push({ kind: "label", text, size, color, ...place });
    }
  }
  return { background: scene.definition.backgroundColor, items };
}
