/**
 * Changing and removing the scenes and objects of a project (docs/adr/0073). Each takes an
 * open project and returns a new one, with one more step to undo.
 */
import { EVENT_PLUGINS } from "@fennec-wge/cli/project-rules";
import {
  type EventSheetContext,
  findObjectReferences,
  renameObjectInSheet,
} from "@fennec-wge/compiler";
import {
  type ObjectDefinition,
  type Project,
  type ProjectScene,
  replayPath,
  SHARED_FUNCTIONS_PATH,
  scenePaths,
} from "@fennec-wge/format";
import { editNamed, editNamedObject, type NewScene } from "./create-project.ts";
import { editProject, type OpenProject } from "./open-project.ts";
import { ProjectStorageError } from "./project-storage.ts";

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

/** Gives an object another name, in the event sheets too. */
export function renameObject(open: OpenProject, objectId: string, name: string): OpenProject {
  const from = objectOf(open.project, objectId).name;
  if (name === from) return open;
  return editNamedObject(open, name, (project) => {
    const context = toContext(project);
    const inSheet = (text: string) => renameObjectInSheet(text, from, name, context);
    return {
      ...project,
      objects: project.objects.map((object) =>
        object.id === objectId ? { ...object, name } : object,
      ),
      scenes: project.scenes.map((scene) =>
        scene.events === undefined ? scene : { ...scene, events: inSheet(scene.events) },
      ),
      ...(project.functions === undefined ? {} : { functions: inSheet(project.functions) }),
    };
  });
}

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

/** Removes an object and its instances. Refuses one that events use, and says where. */
export function removeObject(open: OpenProject, objectId: string): OpenProject {
  const { name } = objectOf(open.project, objectId);
  return editProject(open, (project) => {
    const uses = eventUses(open, project, name);
    if (uses.length > 0) {
      throw new ProjectStorageError(
        `Events use ${name}, so it cannot be removed. Change them first: ${list(uses)}`,
      );
    }
    return {
      ...project,
      objects: project.objects.filter(({ id }) => id !== objectId),
      scenes: project.scenes.map((scene) => ({
        ...scene,
        instances: scene.instances.filter((instance) => instance.objectId !== objectId),
      })),
    };
  });
}

/** Changes the name, size or background of a scene, and may make the game start with it. */
export function changeScene(
  open: OpenProject,
  sceneId: string,
  change: NewScene,
  isStart: boolean,
): OpenProject {
  sceneOf(open.project, sceneId);
  return editNamed(open, change.name, (project) => ({
    ...project,
    manifest: isStart ? { ...project.manifest, startSceneId: sceneId } : project.manifest,
    scenes: project.scenes.map((scene) =>
      scene.definition.id === sceneId
        ? { ...scene, definition: { ...scene.definition, ...change } }
        : scene,
    ),
  }));
}

/** Removes a scene, its instances and its events. Refuses one the game or a replay starts with. */
export function removeScene(open: OpenProject, sceneId: string): OpenProject {
  const { name } = sceneOf(open.project, sceneId).definition;
  return editProject(open, (project) => {
    if (project.manifest.startSceneId === sceneId) {
      throw new ProjectStorageError(
        `The game starts with ${name}, so it cannot be removed. Make it start with another scene first`,
      );
    }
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
