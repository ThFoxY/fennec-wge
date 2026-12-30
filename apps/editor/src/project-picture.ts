/**
 * The picture that shows a project on the home page (docs/adr/0086): the one its author chose,
 * or one of the scene. Small, and kept on the device.
 */
import type { Project, ProjectScene } from "@fennec-wge/format";
import type { StoredPicture } from "./recent-projects.ts";
import { createSceneCanvas } from "./scene-canvas.ts";
import { measureText } from "./scene-state.ts";
import {
  checkImagePixels,
  objectLooks,
  type PlacedInstance,
  placeInstances,
  type Size,
  sceneFrame,
  type View,
} from "./scene-view.ts";

/** Largest picture kept, in pixels: 16:9. */
const PICTURE = { width: 640, height: 360 };
const QUALITY = 0.85;

/**
 * The part of a scene in its picture: 16:9, no taller than the screen of the game, from the
 * bottom left, where the level of most games starts.
 */
export function pictureView(scene: Size, screen: Size): View {
  const ratio = PICTURE.width / PICTURE.height;
  const height = Math.min(scene.height, scene.width / ratio, screen.height);
  return { x: 0, y: scene.height - height, zoom: PICTURE.height / height };
}

/** Moves what is fixed to the screen, such as a score, where the view shows it. */
export function fixToView(
  scene: ProjectScene,
  placed: readonly PlacedInstance[],
  view: View,
): PlacedInstance[] {
  const fixed = new Set(
    scene.definition.layers.filter((layer) => !layer.followsCamera).map(({ id }) => id),
  );
  return placed.map((item) =>
    fixed.has(item.instance.layerId)
      ? { ...item, at: { ...item.at, x: item.at.x + view.x, y: item.at.y + view.y } }
      : item,
  );
}

/** Draws a scene as it starts, without the grid or the selection of the editor. */
export async function takePicture(
  project: Project,
  images: ReadonlyMap<string, Blob>,
  scene: ProjectScene,
): Promise<StoredPicture> {
  const holder = document.createElement("div");
  // shortcut: loads every image of the project again, share them with the scene editor when slow.
  const canvas = createSceneCanvas(holder);
  try {
    await canvas.load(project, images);
    const view = pictureView(scene.definition, project.manifest.settings);
    const placed = placeInstances(scene, objectLooks(project, measureText));
    canvas.show(sceneFrame(scene, fixToView(scene, placed, view), view), view, PICTURE);
    const drawn = holder.querySelector("canvas");
    if (drawn === null) throw new Error("The scene has no canvas");
    // At once: the browser may clear what the graphics card drew before the next task.
    return await toPicture(drawn, PICTURE);
  } finally {
    canvas.destroy();
  }
}

/** Makes a small copy of the picture the author chose, whole. */
export async function shrinkPicture(project: Project, image: Blob): Promise<StoredPicture> {
  checkImagePixels(project.images);
  const bitmap = await createImageBitmap(image);
  try {
    const { width, height } = bitmap;
    const scale = Math.min(PICTURE.width / width, PICTURE.height / height, 1);
    return await toPicture(bitmap, {
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
    });
  } finally {
    bitmap.close();
  }
}

/** Copies what is drawn, before anything else runs, then packs it. */
async function toPicture(
  source: HTMLCanvasElement | ImageBitmap,
  { width, height }: Size,
): Promise<StoredPicture> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.drawImage(source, 0, 0, width, height);
  const pack = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, QUALITY));
  let blob = await pack("image/webp");
  // A browser that cannot write WebP gives a PNG, several times larger.
  if (blob?.type !== "image/webp") blob = await pack("image/jpeg");
  if (blob === null) throw new Error("The picture cannot be written");
  return { bytes: await blob.arrayBuffer(), type: blob.type };
}
