/** The folders that sort the objects of a project (docs/adr/0089). The game never sees them. */
import {
  type FolderDefinition,
  folderPathError,
  type ObjectDefinition,
  type Project,
} from "@fennec-wge/format";

/** A folder in the project tree, with what it holds. */
export interface FolderNode {
  /** Such as `Enemies/Flying`; `""` for the top of the tree. */
  readonly path: string;
  readonly name: string;
  readonly color: string | undefined;
  readonly folders: readonly FolderNode[];
  readonly objects: readonly ObjectDefinition[];
}

type Sorted = Pick<Project, "objects" | "folders">;

/** The folder a folder is in: `Enemies/Flying` → `Enemies`, and `""` at the top. */
export const parentFolder = (path: string): string =>
  path.slice(0, Math.max(0, path.lastIndexOf("/")));

/** The last part of the path of a folder. */
export const folderName = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

/** Tells whether a path is a folder or something inside it. */
export const isWithin = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(`${folder}/`);

/** Every folder: those of the objects, those with a file, and the folders they are in. */
export function folderPaths({ objects, folders = [] }: Sorted): string[] {
  const paths = new Set<string>();
  for (const start of [
    ...objects.map(({ folder }) => folder),
    ...folders.map(({ path }) => path),
  ]) {
    for (let path = start; path !== "" && !paths.has(path); path = parentFolder(path)) {
      paths.add(path);
    }
  }
  return [...paths].sort((a, b) => a.localeCompare(b));
}

/** The folders and the objects as a tree, by name. */
export function folderTree(project: Sorted): FolderNode {
  const colors = new Map(project.folders?.map(({ path, color }) => [path, color]));
  const inside = Map.groupBy(folderPaths(project), parentFolder);
  const objects = Map.groupBy(
    project.objects.toSorted((a, b) => a.name.localeCompare(b.name)),
    ({ folder }) => folder,
  );
  const node = (path: string): FolderNode => ({
    path,
    name: folderName(path),
    color: colors.get(path),
    folders: (inside.get(path) ?? []).map(node),
    objects: objects.get(path) ?? [],
  });
  return node("");
}

/**
 * Leaves a file only to the folders with a color and to the empty ones, and gives one to those of
 * `kept` that just lost what they held: a folder goes away when the user deletes it, not before.
 */
export function settleFolders(project: Project, kept: readonly string[]): Project {
  const left = new Set(folderPaths(project));
  const emptied: FolderDefinition[] = kept
    .filter((path) => !left.has(path) && folderPathError(path) === undefined)
    .map((path) => ({ path }));
  const all = [...(project.folders ?? []), ...emptied];
  const holds = (folder: string) =>
    project.objects.some((object) => isWithin(object.folder, folder)) ||
    all.some(({ path }) => path !== folder && isWithin(path, folder));
  return {
    ...project,
    folders: all.filter(({ path, color }) => color !== undefined || !holds(path)),
  };
}
