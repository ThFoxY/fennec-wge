/** Creating, changing and deleting the folders of objects (docs/adr/0089), as edits. */
import {
  type FolderDefinition,
  folderFilePath,
  folderPathError,
  type ObjectDefinition,
  type Project,
} from "@fennec-wge/format";
import { folderPaths, isWithin, parentFolder, settleFolders } from "./folders.ts";
import { withoutObjects } from "./manage-project.ts";
import { editProject, type OpenProject } from "./open-project.ts";
import { ProjectStorageError } from "./project-storage.ts";

const moveObjects = (objects: readonly ObjectDefinition[], move: (path: string) => string) =>
  objects.map((object) => ({ ...object, folder: move(object.folder) }));

/**
 * Creates a folder, or changes the name, the place and the color of `from`: its objects and the
 * folders inside it follow.
 */
export function setFolder(
  open: OpenProject,
  { path, color }: FolderDefinition,
  from?: string,
): OpenProject {
  const error = folderPathError(path);
  if (error !== undefined) throw new ProjectStorageError(`The folder ${error}`);
  if (from !== undefined && from !== path && isWithin(path, from)) {
    throw new ProjectStorageError("A folder cannot go inside itself");
  }
  return editProject(open, (project) => {
    const others = folderPaths(project).filter(
      (other) => from === undefined || !isWithin(other, from),
    );
    const same = others.find((other) => folderFilePath(other) === folderFilePath(path));
    if (same !== undefined) {
      throw new ProjectStorageError(`The project already has the folder ${same}: use another name`);
    }
    const move = (old: string) =>
      from !== undefined && isWithin(old, from) ? path + old.slice(from.length) : old;
    const folders = (project.folders ?? [])
      .filter((folder) => folder.path !== from)
      .map((folder) => ({ ...folder, path: move(folder.path) }));
    const folder = color === undefined ? { path } : { path, color };
    const changed = {
      ...project,
      objects: moveObjects(project.objects, move),
      folders: [...folders, folder],
    };
    return settleFolders(changed, others);
  });
}

/** Deletes a folder alone: what it holds goes to the folder above. */
export function removeFolder(open: OpenProject, path: string): OpenProject {
  return editProject(open, (project) => {
    const above = parentFolder(path);
    const move = (old: string) => {
      if (!isWithin(old, path)) return old;
      const rest = old.slice(path.length + 1);
      return [above, rest].filter((part) => part !== "").join("/");
    };
    const stay = (project.folders ?? []).filter((folder) => !isWithin(folder.path, path));
    const files = new Set(stay.map((folder) => folderFilePath(folder.path)));
    const moved = (project.folders ?? [])
      .filter((folder) => folder.path !== path && isWithin(folder.path, path))
      .map((folder) => ({ ...folder, path: move(folder.path) }))
      // Two folders become one: the color of the one already there stays.
      .filter((folder) => !files.has(folderFilePath(folder.path)));
    const changed = {
      ...project,
      objects: moveObjects(project.objects, move),
      folders: [...stay, ...moved],
    };
    return settleFolders(changed, above === "" ? [] : [above]);
  });
}

/** The objects in a folder and in those inside it. */
export const objectsWithin = ({ objects }: Pick<Project, "objects">, path: string) =>
  objects.filter(({ folder }) => isWithin(folder, path));

/** Deletes a folder with its objects. Refuses when events use one, and says where. */
export function removeFolderWithContent(open: OpenProject, path: string): OpenProject {
  return editProject(open, (project) => {
    const without = withoutObjects(open, project, objectsWithin(project, path));
    const folders = project.folders?.filter((folder) => !isWithin(folder.path, path)) ?? [];
    const above = parentFolder(path);
    return settleFolders({ ...without, folders }, above === "" ? [] : [above]);
  });
}

/** Puts an object in a folder; `""` for none. */
export function moveObject(open: OpenProject, objectId: string, folder: string): OpenProject {
  return editProject(open, (project) =>
    settleFolders(
      {
        ...project,
        objects: project.objects.map((object) =>
          object.id === objectId ? { ...object, folder } : object,
        ),
      },
      folderPaths(project),
    ),
  );
}
