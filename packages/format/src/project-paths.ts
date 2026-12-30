/**
 * Where each part of a project is stored (docs/adr/0036). Paths are relative to the project
 * folder and always use `/`.
 */
import { MANIFEST_PATH } from "./migrations.ts";
import { toSlug } from "./names.ts";
import { REPLAY_NAME_PATTERN } from "./replays.ts";

/** Folder of object files. */
export const OBJECTS_FOLDER = "objects";

/** Folder of scene folders. */
export const SCENES_FOLDER = "scenes";

/** Suffix of an object file. */
export const OBJECT_FILE_SUFFIX = ".object.json";

/** Name of a scene's settings file. */
export const SCENE_FILE = "scene.json";

/** Name of a scene's instances file. */
export const INSTANCES_FILE = "instances.jsonl";

/** Suffix of an event sheet. */
export const EVENTS_FILE_SUFFIX = ".events";

/** The event functions every scene may call, at the project's root (docs/adr/0060). */
export const SHARED_FUNCTIONS_PATH = "functions.events";

/** Folder of replay files (docs/adr/0064). */
export const REPLAYS_FOLDER = "replays";

/** Suffix of a replay file. */
export const REPLAY_FILE_SUFFIX = ".replay.json";

/** Path of the replay with this name: `collect-gem` → `replays/collect-gem.replay.json`. */
export function replayPath(name: string): string {
  return `${REPLAYS_FOLDER}/${name}${REPLAY_FILE_SUFFIX}`;
}

/** Folder of the files that give the folders of objects a color (docs/adr/0089). */
export const FOLDERS_FOLDER = "folders";

/** Suffix of a folder's file. */
const FOLDER_FILE_SUFFIX = ".folder.json";

/** Path of the file of a folder: `Enemies/Flying` → `folders/enemies/flying.folder.json`. */
export function folderFilePath(folder: string): string {
  return `${FOLDERS_FOLDER}/${folder.split("/").map(toSlug).join("/")}${FOLDER_FILE_SUFFIX}`;
}

/** Folder of assets: images, and later sounds and fonts. */
export const ASSETS_FOLDER = "assets";

/** Extensions of the image files Fennec uses, in lower case; matched without case. */
export const IMAGE_EXTENSIONS: readonly string[] = [".png", ".jpg", ".jpeg", ".webp"];

/** Suffix of an image's settings file, added to the image's own name. */
export const IMAGE_SETTINGS_SUFFIX = ".json";

/** Path of the settings file of an image: `assets/hero.png` → `assets/hero.png.json`. */
export function imageSettingsPath(imagePath: string): string {
  return `${imagePath}${IMAGE_SETTINGS_SUFFIX}`;
}

/** Tells whether a path in `assets/` names an image, from its extension. */
function isImagePath(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  return IMAGE_EXTENSIONS.some(
    (extension) => name.endsWith(extension) && name.length > extension.length,
  );
}

/** Path of the file of the object with this name. */
export function objectPath(name: string): string {
  return `${OBJECTS_FOLDER}/${toSlug(name)}${OBJECT_FILE_SUFFIX}`;
}

/** Paths of the files of the scene with this name. */
export function scenePaths(name: string): {
  folder: string;
  scene: string;
  instances: string;
  events: string;
} {
  const slug = toSlug(name);
  const folder = `${SCENES_FOLDER}/${slug}`;
  return {
    folder,
    scene: `${folder}/${SCENE_FILE}`,
    instances: `${folder}/${INSTANCES_FILE}`,
    events: eventsPathIn(folder),
  };
}

/** Path of the event sheet in a scene folder: `scenes/level-1` → `scenes/level-1/level-1.events`. */
export function eventsPathIn(folder: string): string {
  return `${folder}/${folder.slice(folder.lastIndexOf("/") + 1)}${EVENTS_FILE_SUFFIX}`;
}

/** What a file is, from its path alone. */
export type ProjectFileKind =
  | { readonly kind: "manifest" }
  | { readonly kind: "generated" }
  | { readonly kind: "object" }
  | { readonly kind: "folder" }
  | { readonly kind: "scene"; readonly folder: string }
  | { readonly kind: "instances"; readonly folder: string }
  | { readonly kind: "events"; readonly folder: string }
  | { readonly kind: "functions" }
  | { readonly kind: "replay"; readonly name: string }
  | { readonly kind: "image" }
  | { readonly kind: "image-settings"; readonly image: string }
  | { readonly kind: "unknown" }
  | { readonly kind: "other" };

/**
 * Classifies a file by its path. `image` is an image in `assets/`, at any depth, and
 * `image-settings` its settings file. `unknown` is a file in `objects/`, `folders/`,
 * `scenes/` or `replays/` that the format does not define; `other` is any other file, such as a sound.
 */
export function classifyPath(path: string): ProjectFileKind {
  if (path === MANIFEST_PATH) return { kind: "manifest" };
  if (path === SHARED_FUNCTIONS_PATH) return { kind: "functions" };
  if (path === ".gitignore" || path === ".gitattributes") return { kind: "generated" };
  const parts = path.split("/");
  if (parts[0] === OBJECTS_FOLDER) {
    const name = parts[1] ?? "";
    const isObject =
      parts.length === 2 &&
      name.endsWith(OBJECT_FILE_SUFFIX) &&
      name.length > OBJECT_FILE_SUFFIX.length;
    return isObject ? { kind: "object" } : { kind: "unknown" };
  }
  if (parts[0] === FOLDERS_FOLDER) {
    const name = parts.at(-1) ?? "";
    const isFolder = name.endsWith(FOLDER_FILE_SUFFIX) && name.length > FOLDER_FILE_SUFFIX.length;
    return parts.length > 1 && isFolder ? { kind: "folder" } : { kind: "unknown" };
  }
  if (parts[0] === REPLAYS_FOLDER) {
    const file = parts[1] ?? "";
    const name = file.slice(0, -REPLAY_FILE_SUFFIX.length);
    const isReplay =
      parts.length === 2 && file.endsWith(REPLAY_FILE_SUFFIX) && REPLAY_NAME_PATTERN.test(name);
    return isReplay ? { kind: "replay", name } : { kind: "unknown" };
  }
  if (parts[0] === SCENES_FOLDER) {
    if (parts.length !== 3) return { kind: "unknown" };
    const folder = `${SCENES_FOLDER}/${parts[1]}`;
    if (parts[2] === SCENE_FILE) return { kind: "scene", folder };
    if (parts[2] === INSTANCES_FILE) return { kind: "instances", folder };
    // Case-insensitive, so a folder renamed by case only keeps its event sheet.
    if (parts[2]?.toLowerCase() === `${parts[1]}${EVENTS_FILE_SUFFIX}`.toLowerCase()) {
      return { kind: "events", folder };
    }
    return { kind: "unknown" };
  }
  if (parts[0] === ASSETS_FOLDER && parts.length > 1) {
    if (isImagePath(path)) return { kind: "image" };
    if (path.endsWith(IMAGE_SETTINGS_SUFFIX)) {
      const image = path.slice(0, -IMAGE_SETTINGS_SUFFIX.length);
      if (isImagePath(image)) return { kind: "image-settings", image };
    }
  }
  return { kind: "other" };
}
