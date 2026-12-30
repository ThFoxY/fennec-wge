/**
 * Changing and removing the scenes and objects of a project (docs/adr/0073). Each takes an
 * open project and returns a new one, with one more step to undo.
 */
import { EVENT_PLUGINS } from "@fennec-wge/cli/project-rules";
import {
  type EventSheetContext,
  findObjectReferences,
  renameInSheet,
  type SheetRenames,
} from "@fennec-wge/compiler";
import {
  createId,
  DEFAULT_IMAGE_SETTINGS,
  type Instance,
  type ObjectDefinition,
  type Project,
  type ProjectScene,
  replayPath,
  SHARED_FUNCTIONS_PATH,
  scenePaths,
} from "@fennec-wge/format";
import { editNamed, editNamedObject, type NewScene } from "./create-project.ts";
import { folderPaths, settleFolders } from "./folders.ts";
import { freeImagePath } from "./image-import.ts";
import { editProject, type OpenProject, setImage } from "./open-project.ts";
import { ProjectStorageError } from "./project-storage.ts";
import { renamedRows, toVariables, type VariableRow } from "./variable-rows.ts";

function objectOf(project: Project | undefined, objectId: string): ObjectDefinition {
  const object = project?.objects.find(({ id }) => id === objectId);
  if (object === undefined) throw new ProjectStorageError("This object is no longer here");
  return object;
}

function sceneOf(project: Project | undefined, sceneId: string): ProjectScene {
  const scene = project?.scenes.find(({ definition }) => definition.id === sceneId);
  if (scene === undefined) throw new ProjectStorageError("This scene is no longer here");
  return scene;
}

const toContext = ({ objects }: Project): EventSheetContext => ({ ...EVENT_PLUGINS, objects });

/** Renames in the shared functions, and in the events of every scene or of one. */
function renameInEvents(project: Project, renames: SheetRenames, sceneId?: string): Project {
  const context = toContext(project);
  const inSheet = (text: string) => renameInSheet(text, renames, context);
  const scenes = project.scenes.map((scene) =>
    scene.events === undefined || (sceneId !== undefined && scene.definition.id !== sceneId)
      ? scene
      : { ...scene, events: inSheet(scene.events) },
  );
  return project.functions === undefined || sceneId !== undefined
    ? { ...project, scenes }
    : { ...project, scenes, functions: inSheet(project.functions) };
}

/** The values an instance keeps of its own when the variables of its object change. */
function keepOwnVariables({ variables = {}, ...instance }: Instance, rows: readonly VariableRow[]) {
  const kept = rows.flatMap(({ from, name, value }) => {
    const own = from !== undefined && Object.hasOwn(variables, from) ? variables[from] : undefined;
    return own !== undefined && typeof own === typeof value ? [[name, own] as const] : [];
  });
  return kept.length === 0 ? instance : { ...instance, variables: Object.fromEntries(kept) };
}

/** What the user may change in an object. */
export interface ObjectChange
  extends Pick<ObjectDefinition, "name" | "folder" | "properties" | "behaviors"> {
  readonly variables: readonly VariableRow[];
  /** New names of its animations, by the names they had. */
  readonly renamedAnimations?: ReadonlyMap<string, string>;
}

/**
 * Changes an object. The events follow the new names of the object, of its variables and of
 * its animations (docs/adr/0074).
 */
export function changeObject(
  open: OpenProject,
  objectId: string,
  { variables: rows, renamedAnimations: animations = new Map(), ...change }: ObjectChange,
): OpenProject {
  const { name, variables: before } = objectOf(open.project, objectId);
  const variables = toVariables(rows);
  const renamedVariables = renamedRows(rows, Object.keys(before));
  const editAs = change.name === name ? editNamed : editNamedObject;
  return editAs(open, change.name, (project) => {
    const renamed = renameInEvents(project, {
      object: { name, to: change.name, variables: renamedVariables, keys: { animations } },
    });
    const changed = {
      ...renamed,
      objects: project.objects.map((object) =>
        object.id === objectId ? { ...object, ...change, variables } : object,
      ),
      scenes: renamed.scenes.map((scene) => ({
        ...scene,
        instances: scene.instances.map((instance) =>
          instance.objectId === objectId ? keepOwnVariables(instance, rows) : instance,
        ),
      })),
    };
    return settleFolders(changed, folderPaths(project));
  });
}

/** Changes the variables of the game, which every event sheet may read. */
export function changeGameVariables(open: OpenProject, rows: readonly VariableRow[]): OpenProject {
  const variables = toVariables(rows);
  return editProject(open, (project) => ({
    ...renameInEvents(project, {
      gameVariables: renamedRows(rows, Object.keys(project.manifest.variables)),
    }),
    manifest: { ...project.manifest, variables },
  }));
}

/** What the user may change about the picture of a project (docs/adr/0086). */
export interface PictureChange {
  /** The image chosen, by the name of its file; `"none"` removes the one chosen before. */
  readonly picture: { readonly name: string; readonly content: Blob } | "kept" | "none";
  /** Whether saving takes a picture of the scene, while none is chosen. */
  readonly isAutomatic: boolean;
}

/** Changes the picture of a project. The image it had stays: an object may show it. */
export async function changePicture(
  open: OpenProject,
  { picture: chosen, isAutomatic }: PictureChange,
): Promise<OpenProject> {
  let withImage = open;
  let path = chosen === "none" ? undefined : open.project?.manifest.picture;
  if (typeof chosen === "object") {
    path = freeImagePath(chosen.name, open.current.files.keys());
    withImage = await setImage(open, path, chosen.content, DEFAULT_IMAGE_SETTINGS);
  }
  const changed = editProject(withImage, (project) => {
    const { picture: _picture, automaticPicture: _automatic, ...manifest } = project.manifest;
    return {
      ...project,
      manifest: {
        ...manifest,
        ...(path === undefined ? {} : { picture: path }),
        ...(isAutomatic ? {} : { automaticPicture: false as const }),
      },
    };
  });
  // One step to undo, for the image and what names it.
  return withImage === open ? changed : { ...changed, past: withImage.past };
}

/** Gives a project an ID of its own, for a copy of another one. */
export const renewId = (open: OpenProject): OpenProject =>
  editProject(open, (project) => ({
    ...project,
    manifest: { ...project.manifest, id: createId() },
  }));

/** Most files, and lines of each, that a refusal lists. */
const MAX_LISTED = 10;

/** A list for a message, cut when it is long: `3, 8 and 40 more`. */
function list(items: readonly (string | number)[]): string {
  const more = items.length - MAX_LISTED;
  return items.slice(0, MAX_LISTED).join(", ") + (more > 0 ? ` and ${more} more` : "");
}

/** Where events name an object: `scenes/cave/cave.events (lines 3, 8)`. */
function eventUses(open: OpenProject, project: Project, name: string): string[] {
  const sheets = project.scenes.map(
    ({ definition, events }) => [scenePaths(definition.name).events, events] as const,
  );
  const context = toContext(project);
  return [...sheets, [SHARED_FUNCTIONS_PATH, project.functions] as const].flatMap(
    ([path, canonical]) => {
      // The lines the user sees in the file, which may not be in canonical form.
      const text = open.current.files.get(path) ?? canonical;
      const found = text === undefined ? [] : findObjectReferences(text, name, context);
      const lines = [...new Set(found.map(({ line }) => line))].sort((a, b) => a - b);
      if (lines.length === 0) return [];
      return [`${path} (line${lines.length === 1 ? "" : "s"} ${list(lines)})`];
    },
  );
}

/** Takes objects and their instances out. Refuses when events use one, and says where. */
export function withoutObjects(
  open: OpenProject,
  project: Project,
  objects: readonly ObjectDefinition[],
): Project {
  const used = objects.flatMap(({ name }) => {
    const uses = eventUses(open, project, name);
    return uses.length === 0 ? [] : [{ name, uses }];
  });
  if (used.length > 0) {
    const names = list(used.map(({ name }) => name));
    const uses = list([...new Set(used.flatMap((one) => one.uses))]);
    throw new ProjectStorageError(
      `Events use ${names}, so ${used.length === 1 ? "it" : "they"} cannot be removed. Change them first: ${uses}`,
    );
  }
  const removed = new Set(objects.map(({ id }) => id));
  return {
    ...project,
    objects: project.objects.filter(({ id }) => !removed.has(id)),
    scenes: project.scenes.map((scene) => ({
      ...scene,
      instances: scene.instances.filter(({ objectId }) => !removed.has(objectId)),
    })),
  };
}

/** Removes an object and its instances. Refuses one that events use, and says where. */
export function removeObject(open: OpenProject, objectId: string): OpenProject {
  const object = objectOf(open.project, objectId);
  return editProject(open, (project) =>
    settleFolders(withoutObjects(open, project, [object]), folderPaths(project)),
  );
}

/**
 * Puts a scene at a place among the others, from 0 (docs/adr/0087): the game starts with the
 * first one. Only its own number changes, so that two people can each move a scene.
 */
function placeScene(
  scenes: readonly ProjectScene[],
  sceneId: string,
  place: number,
): readonly ProjectScene[] {
  const from = scenes.findIndex(({ definition }) => definition.id === sceneId);
  const scene = scenes[from];
  if (scene === undefined || from === place) return scenes;
  const others = scenes.toSpliced(from, 1);
  const before = others[place - 1]?.definition.order;
  const after = others[place]?.definition.order;
  const order =
    before === undefined
      ? (after ?? 2) - 1
      : after === undefined
        ? before + 1
        : before + (after - before) / 2;
  const withOrder = ({ definition, ...rest }: ProjectScene, newOrder: number) => ({
    ...rest,
    definition: { ...definition, order: newOrder },
  });
  const moved = others.toSpliced(place, 0, withOrder(scene, order));
  const isBetween = (before ?? -Infinity) < order && order < (after ?? Infinity);
  // No number is left between the two, or a Git merge gave both the same.
  return isBetween ? moved : moved.map((other, index) => withOrder(other, index + 1));
}

/** Moves a scene to a place among the others, from 0; the nearest one when there is none. */
export function moveScene(open: OpenProject, sceneId: string, place: number): OpenProject {
  return editProject(open, (project) => {
    const last = project.scenes.length - 1;
    const scenes = placeScene(project.scenes, sceneId, Math.max(0, Math.min(place, last)));
    return { ...project, scenes };
  });
}

/** Changes the settings and variables of a scene, and may make the game start with it. */
export function changeScene(
  open: OpenProject,
  sceneId: string,
  change: NewScene,
  isStart: boolean,
  rows: readonly VariableRow[],
): OpenProject {
  const { definition } = sceneOf(open.project, sceneId);
  const variables = toVariables(rows);
  const sceneVariables = renamedRows(rows, Object.keys(definition.variables));
  return editNamed(open, change.name, (project) => {
    const scenes = renameInEvents(project, { sceneVariables }, sceneId).scenes.map((scene) =>
      scene.definition.id === sceneId
        ? { ...scene, definition: { ...scene.definition, ...change, variables } }
        : scene,
    );
    return { ...project, scenes: isStart ? placeScene(scenes, sceneId, 0) : scenes };
  });
}

/** Removes a scene, its instances and its events. Refuses one that a replay starts in. */
export function removeScene(open: OpenProject, sceneId: string): OpenProject {
  const { name } = sceneOf(open.project, sceneId).definition;
  return editProject(open, (project) => {
    const replays = (project.replays ?? []).filter((replay) => replay.sceneId === sceneId);
    if (replays.length > 0) {
      throw new ProjectStorageError(
        `Replays start in ${name}, so it cannot be removed. Remove them first: ${list(replays.map((replay) => replayPath(replay.name)))}`,
      );
    }
    return {
      ...project,
      scenes: project.scenes.filter(({ definition }) => definition.id !== sceneId),
    };
  });
}
