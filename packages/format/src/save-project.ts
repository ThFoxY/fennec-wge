/**
 * Saves a project as files in canonical form (docs/adr/0038).
 */
import { toCanonicalJson, toCanonicalJsonLines } from "./canonical-json.ts";
import { GENERATED_FILES, updateGeneratedBlock } from "./generated-files.ts";
import { MANIFEST_PATH } from "./migrations.ts";
import {
  folderFilePath,
  imageSettingsPath,
  objectPath,
  replayPath,
  SHARED_FUNCTIONS_PATH,
  scenePaths,
} from "./project-paths.ts";
import type { ReplayDefinition } from "./replays.ts";
import type {
  FolderDefinition,
  ImageSettings,
  Instance,
  ObjectDefinition,
  ProjectManifest,
  SceneDefinition,
} from "./schemas.ts";

/**
 * A project's files, by path relative to the project folder (with `/`), as text. Images
 * are listed too, so their settings can be checked, but their content is never read: give
 * them any text, such as `""`.
 */
export type ProjectFiles = ReadonlyMap<string, string>;

/** A scene with its instances and event sheet. */
export interface ProjectScene {
  readonly definition: SceneDefinition;
  readonly instances: readonly Instance[];
  /**
   * Event sheet text (docs/adr/0052). The format keeps it as is; the `checkEvents` option
   * of `loadProject` checks it and gives its canonical form.
   */
  readonly events?: string;
}

/** An image of the project, and its settings (docs/adr/0048). */
export interface ProjectImage {
  /** Path of the image file, such as `assets/sprites/hero.png`. */
  readonly path: string;
  readonly settings: ImageSettings;
  /** Size in pixels, read from the file when `loadProject` is given its header. */
  readonly width?: number;
  readonly height?: number;
}

/** A replay of the project (docs/adr/0064), named after its file. */
export interface ProjectReplay extends ReplayDefinition {
  /** The file name without `.replay.json`, such as `collect-gem`. */
  readonly name: string;
}

/** A whole game project, in memory. */
export interface Project {
  readonly manifest: ProjectManifest;
  readonly objects: readonly ObjectDefinition[];
  readonly scenes: readonly ProjectScene[];
  /** Text of `functions.events`, the event functions every scene may call (docs/adr/0060). */
  readonly functions?: string;
  /** Folders of objects with a color, or empty, sorted by path; none when left out. */
  readonly folders?: readonly FolderDefinition[];
  /** Every image in `assets/`, sorted by path. */
  readonly images: readonly ProjectImage[];
  /** Every replay in `replays/`, sorted by name; none when left out. */
  readonly replays?: readonly ProjectReplay[];
}

/** Thrown when a project cannot be saved, because two entities would share a file. */
export class SaveProjectError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SaveProjectError";
  }
}

/**
 * Returns the files of a project in canonical form. `previous` holds the files on disk, so
 * the user's lines in `.gitignore` and `.gitattributes` are kept. Image files are not
 * returned: only their settings files.
 */
export function saveProject(
  project: Project,
  previous: ProjectFiles = new Map(),
): Map<string, string> {
  const files = new Map<string, string>();
  const add = (path: string, text: string, owner: string): void => {
    if (files.has(path)) {
      throw new SaveProjectError(
        `${owner} would be saved to ${path}, which is already used. Rename one of them`,
      );
    }
    files.set(path, text);
  };

  add(MANIFEST_PATH, toCanonicalJson(project.manifest), "The manifest");
  for (const file of GENERATED_FILES) {
    add(file, updateGeneratedBlock(file, previous.get(file)), file);
  }
  for (const object of project.objects) {
    add(objectPath(object.name), toCanonicalJson(object), `Object "${object.name}"`);
  }
  for (const { path, color } of project.folders ?? []) {
    const folder = color === undefined ? { path } : { color, path };
    add(folderFilePath(path), toCanonicalJson(folder), `Folder "${path}"`);
  }
  for (const scene of project.scenes) {
    const paths = scenePaths(scene.definition.name);
    const owner = `Scene "${scene.definition.name}"`;
    add(paths.scene, toCanonicalJson(scene.definition), owner);
    add(paths.instances, toCanonicalJsonLines(sortById(scene.instances)), owner);
    if (scene.events !== undefined) add(paths.events, scene.events, owner);
  }
  if (project.functions !== undefined) {
    add(SHARED_FUNCTIONS_PATH, project.functions, "The shared functions");
  }
  for (const image of project.images) {
    add(imageSettingsPath(image.path), toCanonicalJson(image.settings), `Image ${image.path}`);
  }
  for (const { name, ...replay } of project.replays ?? []) {
    add(replayPath(name), toCanonicalJson(replay), `Replay ${name}`);
  }
  return files;
}

/** Sorts entities by ID, comparing UTF-16 code units. */
export function sortById<T extends { readonly id: string }>(entities: readonly T[]): T[] {
  return [...entities].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
