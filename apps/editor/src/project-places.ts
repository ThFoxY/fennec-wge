/** Remembers projects for the home page, and finds them again (docs/adr/0085). */
import { MANIFEST_PATH, type ProjectScene } from "@fennec-wge/format";
import { browserFolder } from "./browser-folder.ts";
import { folderStorage } from "./folder-storage.ts";
import type { OpenProject } from "./open-project.ts";
import { shrinkPicture, takePicture } from "./project-picture.ts";
import { type ProjectStorage, ProjectStorageError } from "./project-storage.ts";
import {
  listRecent,
  type ProjectPlace,
  type RecentProject,
  removeRecent,
  type StoredPicture,
  updateRecent,
} from "./recent-projects.ts";

/** Tells whether two places are the same folder. A zip has no place to compare. */
export async function isSamePlace(one: ProjectPlace, other: ProjectPlace): Promise<boolean> {
  if (one.kind === "folder" && other.kind === "folder") {
    return one.handle.isSameEntry(other.handle);
  }
  if (one.kind === "desktop" && other.kind === "desktop") return one.path === other.path;
  return true;
}

/** Tells whether a folder is still there, with a project in it. */
async function holdsProject(handle: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    await handle.getFileHandle(MANIFEST_PATH);
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotFoundError") return false;
    throw error;
  }
}

/** Gives the storage of a project; undefined when its folder is gone. Not for a zip. */
export async function findProject({
  id,
  name,
  place,
}: RecentProject): Promise<ProjectStorage | undefined> {
  if (place.kind === "desktop") {
    const { findDesktopProject } = await import("./desktop-folder.ts");
    const folder = await findDesktopProject(id);
    return folder === undefined ? undefined : folderStorage(folder);
  }
  if (place.kind === "zip") return undefined;
  // The browser asks again, once for each visit.
  if ((await place.handle.requestPermission?.({ mode: "readwrite" })) === "denied") {
    throw new ProjectStorageError(`The browser may not open the folder of ${name}`);
  }
  if (!(await holdsProject(place.handle))) return undefined;
  return folderStorage(browserFolder(place.handle));
}

/** Remembers a project just opened or saved, with its place. One with errors has no name to show. */
export async function rememberProject({ project, storage }: OpenProject): Promise<void> {
  if (project === undefined) return;
  const { id, name, gameType, picture } = project.manifest;
  const { place } = storage;
  if (place.kind === "desktop") {
    const { rememberDesktopProject } = await import("./desktop-folder.ts");
    await rememberDesktopProject(id, place.path);
  }
  await updateRecent(id, (before) => {
    // A folder opens again by itself: a zip of the same project does not take its place.
    const kept = place.kind === "zip" && before !== undefined ? before : undefined;
    return {
      id,
      name,
      gameType,
      style: project.scenes[0]?.definition.style ?? before?.style ?? "2d",
      place: kept?.place ?? place,
      where: kept?.where ?? (place.kind === "desktop" ? place.path : storage.name),
      openedAt: Date.now(),
      isPinned: before?.isPinned ?? false,
      isMissing: kept?.isMissing ?? false,
      picture: before?.picture,
      isPictureChosen: picture !== undefined,
    };
  });
}

/**
 * Keeps the picture of a project: the one its author chose, or one of `scene`, or none when
 * the project turns that off.
 */
export async function keepPicture(
  { project, current }: OpenProject,
  scene: ProjectScene | undefined,
): Promise<void> {
  if (project === undefined) return;
  const { id, picture: path, automaticPicture } = project.manifest;
  const chosen = path === undefined ? undefined : current.images.get(path);
  let picture: StoredPicture | undefined;
  if (chosen !== undefined) picture = await shrinkPicture(project, chosen);
  else if (automaticPicture !== false && scene !== undefined) {
    picture = await takePicture(project, current.images, scene);
  }
  await updateRecent(
    id,
    (before) => before && { ...before, picture, isPictureChosen: chosen !== undefined },
  );
}

/** Forgets where a project is. Its files stay. */
export async function forgetProject({ id, place }: RecentProject): Promise<void> {
  if (place.kind === "desktop") {
    const { forgetDesktopProject } = await import("./desktop-folder.ts");
    await forgetDesktopProject(id);
  }
  await removeRecent(id);
}

/** Reads the ID of a project, even of one with errors. */
export function readProjectId({ current }: OpenProject): unknown {
  try {
    return JSON.parse(current.files.get(MANIFEST_PATH) ?? "").id;
  } catch {
    return undefined;
  }
}

/**
 * Gives the project of the list that has the same ID as one just opened from another folder,
 * and is still there: one of them is a copy.
 */
export async function findOriginal({
  project,
  storage,
}: OpenProject): Promise<RecentProject | undefined> {
  if (project === undefined || storage.place.kind === "zip") return undefined;
  const known = (await listRecent()).find(({ id }) => id === project.manifest.id);
  if (known === undefined || known.place.kind === "zip") return undefined;
  if (await isSamePlace(known.place, storage.place)) return undefined;
  try {
    const { place } = known;
    const isThere =
      place.kind === "folder"
        ? await holdsProject(place.handle)
        : (await findProject(known)) !== undefined;
    return isThere ? known : undefined;
  } catch {
    // The browser does not let Fennec look: it may well be there.
    return known;
  }
}
