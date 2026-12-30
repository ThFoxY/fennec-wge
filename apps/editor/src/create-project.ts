/**
 * What the editor creates: a project, its scenes, and objects (docs/adr/0072).
 * `@fennec-wge/format` turns them into files, as when it saves a project.
 */
import { EVENT_PLUGINS } from "@fennec-wge/cli/project-rules";
import {
  type BehaviorDefinition,
  CURRENT_FORMAT_VERSION,
  createId,
  loadProject,
  MANIFEST_PATH,
  type ObjectDefinition,
  type Problem,
  type Project,
  type ProjectManifest,
  type ProjectScene,
  SaveProjectError,
  type SceneDefinition,
  saveProject,
  slugError,
  toSlug,
} from "@fennec-wge/format";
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

/** The slug proposed for a name: `Moon Garden` → `moon-garden` (docs/adr/0083). */
export function suggestSlug(name: string): string {
  const slug = toSlug(name).slice(0, MAX_SLUG_LENGTH).replace(/-$/, "");
  return slugError(slug) === undefined ? slug : "game";
}

/** Longest slug the format takes. */
const MAX_SLUG_LENGTH = 64;

/** The slug, or the first one free with a number: `moon-garden-2`. */
export function freeSlug(slug: string, taken: ReadonlySet<string>): string {
  let free = slug;
  for (let number = 2; taken.has(free); number++) {
    const end = `-${number}`;
    free = `${slug.slice(0, MAX_SLUG_LENGTH - end.length).replace(/-$/, "")}${end}`;
  }
  return free;
}

/** What the user chooses for a new project. Its other settings start empty. */
export type NewProject = Pick<
  ProjectManifest,
  "name" | "slug" | "author" | "description" | "gameType" | "settings"
>;

/**
 * Starts a project in a storage that holds nothing, from the files of a kit: with one empty
 * scene when there are none. Nothing is written before it is saved.
 */
export async function createProject(
  storage: ProjectStorage,
  chosen: NewProject,
  kit: ReadonlyMap<string, Blob> = new Map(),
): Promise<OpenProject> {
  const found = await readFiles(kit);
  const { project: start } =
    kit.size === 0 ? {} : loadProject(found.files, { imageHeaders: found.imageHeaders });
  if (kit.size > 0 && start === undefined) throw new Error(`The kit ${chosen.gameType} is broken`);
  const { width, height } = chosen.settings;
  const scene = { name: "Level 1", width, height, backgroundColor: DEFAULT_BACKGROUND };
  const project: Project = {
    ...start,
    manifest: {
      ...chosen,
      formatVersion: CURRENT_FORMAT_VERSION,
      id: createId(),
      version: "0.1.0",
      copyright: "",
      multiplayer: false,
      variables: start?.manifest.variables ?? {},
    },
    objects: start?.objects ?? [],
    // A scene smaller than the screen would leave a part of it empty.
    scenes: start?.scenes.map(({ definition, ...rest }) => ({
      ...rest,
      definition: {
        ...definition,
        width: Math.max(width, definition.width),
        height: Math.max(height, definition.height),
      },
    })) ?? [toScene(scene, createId(), 1)],
    images: start?.images ?? [],
  };
  const nothing = { files: new Map(), images: new Map(), imageHeaders: new Map(), problems: [] };
  const open = withFiles(
    { storage, saved: nothing, attempts: [], past: [], future: [] },
    { ...found, files: new Map([...found.files, ...saveProject(project)]) },
  );
  const error = open.problems.find(({ severity }) => severity === "error");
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
