/**
 * Where each part of a project is stored (docs/adr/0036). Paths are relative to the project
 * folder and always use `/`.
 */
import { MANIFEST_PATH } from "./migrations.ts";
import { toSlug } from "./names.ts";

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
  | { readonly kind: "scene"; readonly folder: string }
  | { readonly kind: "instances"; readonly folder: string }
  | { readonly kind: "events"; readonly folder: string }
  | { readonly kind: "unknown" }
  | { readonly kind: "other" };

/**
 * Classifies a file by its path. `unknown` is a file in `objects/` or `scenes/` that the
 * format does not define; `other` is any file outside them, such as an asset.
 */
export function classifyPath(path: string): ProjectFileKind {
  if (path === MANIFEST_PATH) return { kind: "manifest" };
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
  return { kind: "other" };
}
