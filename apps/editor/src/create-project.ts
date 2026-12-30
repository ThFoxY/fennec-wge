/**
 * What the editor creates: a project, its scenes, and objects (docs/adr/0072).
 * `@fennec-wge/format` turns them into files, as when it saves a project.
 */
import { EVENT_PLUGINS } from "@fennec-wge/cli/project-rules";
import {
  type BehaviorDefinition,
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
import { editProject, type OpenProject, withFiles } from "./open-project.ts";
import { type ProjectStorage, ProjectStorageError } from "./project-storage.ts";
import { readFiles } from "./read-project.ts";

/** What the user chooses for a new scene. */
export type NewScene = Pick<SceneDefinition, "name" | "width" | "height" | "backgroundColor">;

/** The background of the first scene of a project. */
export const DEFAULT_BACKGROUND = "#87ceeb";

/** The names events give to the built-in behaviors. */
const BEHAVIOR_NAMES: Readonly<Record<string, string>> = {
  "fennec.platform": "Platform",
  "fennec.eight-direction": "EightDirection",
  "fennec.solid": "Solid",
};

/** A behavior of an object, with the default settings. */
export function newBehavior(type: string): BehaviorDefinition {
  return { name: BEHAVIOR_NAMES[type] ?? "Behavior", type, properties: {} };
}

/** The objects made of one picture: their type, and their behaviors. */
const PICTURE_KINDS = {
  active: { type: "fennec.active", behaviors: [] },
  platform: { type: "fennec.active", behaviors: [newBehavior("fennec.platform")] },
  eightDirection: {
    type: "fennec.active",
    behaviors: [newBehavior("fennec.eight-direction")],
  },
  backdrop: { type: "fennec.backdrop", behaviors: [] },
  solid: { type: "fennec.backdrop", behaviors: [newBehavior("fennec.solid")] },
};

/** What an object made of one picture is for. */
export type PictureKind = keyof typeof PICTURE_KINDS;

/** What the user chooses for a new object made from an image. */
export interface NewObject {
  readonly name: string;
  readonly kind: PictureKind;
  readonly image: string;
  /** The cell of the image's grid; undefined for a plain image. */
  readonly cell: number | undefined;
}

/** What the user chooses for a new object that shows a text or a number. */
export type NewLabel = { readonly name: string; readonly size: number; readonly color: string } & (
  | { readonly type: "fennec.text"; readonly text: string }
  | { readonly type: "fennec.counter"; readonly value: number }
);

function toScene(scene: NewScene, id: string, order: number): ProjectScene {
  const layers = [{ id: createId(), name: "Main", followsCamera: true }];
  const definition = { ...scene, id, style: "2d" as const, order, layers, variables: {} };
  return { definition, instances: [] };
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
  const scene = { name: "Level 1", width, height, backgroundColor: DEFAULT_BACKGROUND };
  const project: Project = {
    manifest: {
      formatVersion: CURRENT_FORMAT_VERSION,
      id: createId(),
      slug: zipFolder(name),
      name,
      author: "",
      description: "",
      version: "0.1.0",
      copyright: "",
      gameType: "empty",
      multiplayer: false,
      settings,
      variables: {},
    },
    objects: [],
    scenes: [toScene(scene, createId(), 1)],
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

/**
 * Changes the project, with a scene or an object named by the user, as one edit. The name
 * gives the file name, so it must give one.
 */
export function editNamed(
  open: OpenProject,
  name: string,
  change: (project: Project) => Project,
): OpenProject {
  if (toSlug(name) === "") {
    throw new ProjectStorageError("The name must contain at least one Latin letter or digit");
  }
  try {
    return editProject(open, change);
  } catch (error) {
    if (!(error instanceof SaveProjectError)) throw error;
    throw new ProjectStorageError(`The project already has the name "${name}", or one too close`, {
      cause: error,
    });
  }
}

/** As `editNamed`, for an object, whose name events must be able to write. */
export function editNamedObject(
  open: OpenProject,
  name: string,
  change: (project: Project) => Project,
): OpenProject {
  if (EVENT_PLUGINS.providers.some((provider) => provider.name === name)) {
    throw new ProjectStorageError(`${name} is a built-in of events: choose another name`);
  }
  return editNamed(open, name, change);
}

/** Adds an empty scene, with one layer, after the others. */
export function addScene(open: OpenProject, scene: NewScene, id = createId()): OpenProject {
  return editNamed(open, scene.name, (project) => ({
    ...project,
    scenes: [
      ...project.scenes,
      toScene(scene, id, (project.scenes.at(-1)?.definition.order ?? 0) + 1),
    ],
  }));
}

function insertObject(
  open: OpenProject,
  object: Pick<ObjectDefinition, "id" | "name" | "type" | "properties" | "behaviors">,
): OpenProject {
  return editNamedObject(open, object.name, (project) => ({
    ...project,
    objects: [...project.objects, { ...object, folder: "", variables: {} }],
  }));
}

/** Adds an object that shows a text or a number. */
export function addLabel(
  open: OpenProject,
  { name, type, ...properties }: NewLabel,
  id = createId(),
): OpenProject {
  return insertObject(open, { id, name, type, properties, behaviors: [] });
}

/** Adds an object that shows an image, or one cell of it. */
export function addObject(
  open: OpenProject,
  { name, kind, image, cell }: NewObject,
  id = createId(),
): OpenProject {
  const picture = cell === undefined ? { image } : { image, cell };
  const { type, behaviors } = PICTURE_KINDS[kind];
  const properties: ObjectDefinition["properties"] =
    type === "fennec.backdrop"
      ? picture
      : {
          animations: { idle: { fps: 10, frames: [picture], loop: true } },
          startAnimation: "idle",
        };
  return insertObject(open, { id, name, type, properties, behaviors });
}

/** The name proposed for an object: `assets/my-hero.png` → `My Hero`. */
export function suggestObjectName(imagePath: string): string {
  const file = imagePath.slice(imagePath.lastIndexOf("/") + 1, imagePath.lastIndexOf("."));
  const words = toSlug(file).split("-").filter(Boolean);
  return words.map((word) => `${word[0]?.toUpperCase()}${word.slice(1)}`).join(" ");
}
