/**
 * What the editor creates: a project, its scenes, and objects made from an image
 * (docs/adr/0072). `@fennec-wge/format` turns them into files, as when it saves a project.
 */
import {
  CURRENT_FORMAT_VERSION,
  classifyPath,
  createId,
  DEFAULT_IMAGE_SETTINGS,
  imageSettingsPath,
  MANIFEST_PATH,
  type ObjectDefinition,
  type Problem,
  type Project,
  type ProjectScene,
  type ProjectSettings,
  SaveProjectError,
  type SceneDefinition,
  saveProject,
  toSlug,
} from "@fennec-wge/format";
import { FOLDER_OR_FILE } from "./image-import.ts";
import { editFiles, isBlocked, type OpenProject, withFiles } from "./open-project.ts";
import { type ProjectStorage, ProjectStorageError } from "./project-storage.ts";
import { readFiles } from "./read-project.ts";

/** What the user chooses for a new scene. */
export type NewScene = Pick<SceneDefinition, "name" | "width" | "height" | "backgroundColor">;

/** The background of the first scene of a project. */
export const DEFAULT_BACKGROUND = "#87ceeb";

/** The object types made of one picture. */
export type PictureType = "fennec.active" | "fennec.backdrop";

/** What the user chooses for a new object. */
export interface NewObject {
  readonly name: string;
  readonly type: PictureType;
  readonly image: string;
  /** The cell of the image's grid; undefined for a plain image. */
  readonly cell: number | undefined;
}

function toScene(scene: NewScene, id: string): ProjectScene {
  const layers = [{ id: createId(), name: "Main", followsCamera: true }];
  return { definition: { ...scene, id, folder: "", layers, variables: {} }, instances: [] };
}

/** Why a project cannot be created. No project opens to show the file, so the message names it. */
function refusal({ file, message }: Problem): ProjectStorageError {
  return new ProjectStorageError(file === MANIFEST_PATH ? message : `${file}: ${message}`);
}

/** The folder of a new project in its zip: a name every system can create. */
export function zipFolder(projectName: string): string {
  const slug = toSlug(projectName);
  return FOLDER_OR_FILE.test(slug) ? slug : "game";
}

/**
 * Starts a project in a storage that holds none, with one empty scene. Nothing is written
 * before the user saves. Images already there become part of it, and no file is replaced.
 */
export async function createProject(
  storage: ProjectStorage,
  name: string,
  settings: ProjectSettings,
): Promise<OpenProject> {
  const found = await readFiles(await storage.list());
  for (const path of found.files.keys()) {
    const { kind } = classifyPath(path);
    if (kind === "generated" || kind === "image" || kind === "image-settings") continue;
    throw new ProjectStorageError(
      `${storage.name} already holds ${path}. Open that project, or pick another folder`,
    );
  }
  // Names in another case, such as Scenes/, or files too deep: saving would refuse them later,
  // when the project made here is only in memory.
  if (found.problems[0] !== undefined) throw refusal(found.problems[0]);
  const { width, height } = settings;
  const startSceneId = createId();
  const scene = { name: "Level 1", width, height, backgroundColor: DEFAULT_BACKGROUND };
  const project: Project = {
    manifest: {
      formatVersion: CURRENT_FORMAT_VERSION,
      name,
      startSceneId,
      settings,
      variables: {},
    },
    objects: [],
    scenes: [toScene(scene, startSceneId)],
    images: [...found.images.keys()]
      .filter((path) => !found.files.has(imageSettingsPath(path)))
      .map((path) => ({ path, settings: DEFAULT_IMAGE_SETTINGS })),
  };
  const files = new Map([...found.files, ...saveProject(project, found.files)]);
  const open = withFiles(
    { storage, saved: found, attempts: [], past: [], future: [] },
    { ...found, files },
  );
  const error = open.problems.find(({ severity, fixable }) => severity === "error" && !fixable);
  if (error !== undefined) throw refusal(error);
  return open;
}

/** Adds to the project, as one edit. The name gives the file name, so it must give one. */
function add(open: OpenProject, name: string, change: (project: Project) => Project): OpenProject {
  if (toSlug(name) === "") {
    throw new ProjectStorageError("The name must contain at least one Latin letter or digit");
  }
  // editFiles refuses a project with errors, and says so. They may be names that clash.
  if (open.project === undefined || isBlocked(open)) return editFiles(open, new Map());
  try {
    return editFiles(open, saveProject(change(open.project), open.current.files));
  } catch (error) {
    if (!(error instanceof SaveProjectError)) throw error;
    throw new ProjectStorageError(`The project already has the name "${name}", or one too close`, {
      cause: error,
    });
  }
}

/** Adds an empty scene, with one layer. */
export function addScene(open: OpenProject, scene: NewScene, id = createId()): OpenProject {
  return add(open, scene.name, (project) => ({
    ...project,
    scenes: [...project.scenes, toScene(scene, id)],
  }));
}

/** Adds an object that shows an image, or one cell of it. */
export function addObject(
  open: OpenProject,
  { name, type, image, cell }: NewObject,
  id = createId(),
): OpenProject {
  const picture = cell === undefined ? { image } : { image, cell };
  const properties: ObjectDefinition["properties"] =
    type === "fennec.backdrop"
      ? picture
      : {
          animations: { idle: { fps: 10, frames: [picture], loop: true } },
          startAnimation: "idle",
        };
  const object = { id, name, folder: "", type, properties, variables: {}, behaviors: [] };
  return add(open, name, (project) => ({ ...project, objects: [...project.objects, object] }));
}

/** The name proposed for an object: `assets/my-hero.png` → `My Hero`. */
export function suggestObjectName(imagePath: string): string {
  const file = imagePath.slice(imagePath.lastIndexOf("/") + 1, imagePath.lastIndexOf("."));
  const words = toSlug(file).split("-").filter(Boolean);
  return words.map((word) => `${word[0]?.toUpperCase()}${word.slice(1)}`).join(" ");
}
