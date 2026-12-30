/**
 * What the desktop app adds to the editor (docs/adr/0068): folders on disk, through Tauri's
 * plugins, and a question before the window closes. Loaded only in the desktop app.
 */

import { createId } from "@fennec-wge/format";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { lstat, mkdir, readDir, readFile, remove, rename, writeFile } from "@tauri-apps/plugin-fs";
import type { FolderAccess } from "./folder-storage.ts";
import { MAX_SIZE_IN_MEMORY, ProjectStorageError } from "./project-storage.ts";

/** Where a file is written before it takes its place: Git ignores `.fennec/`. */
const LOCAL_FOLDER = ".fennec";

/** Lets the user pick a folder, the only one the app may then read and write. */
export async function pickDesktopFolder(title: string): Promise<string | undefined> {
  return (await open({ directory: true, recursive: true, title })) ?? undefined;
}

/** Creates a folder in one the user picked. The system refuses a name already taken. */
export async function createDesktopFolder(location: string, name: string): Promise<FolderAccess> {
  // At the root of a disk, such as D:\, the separator is there already.
  const path = `${location.replace(/[\\/]$/, "")}/${name}`;
  await mkdir(path);
  return desktopFolder(path);
}

/**
 * The app keeps the path of a project, by its ID (docs/adr/0085). It refuses a folder that the
 * user did not pick.
 */
export const rememberDesktopProject = (id: string, path: string): Promise<void> =>
  invoke("remember_project", { id, path });

/** Forgets the path of a project. */
export const forgetDesktopProject = (id: string): Promise<void> => invoke("forget_project", { id });

/** Moves the folder of a project to the trash of the system, with everything in it. */
export const deleteDesktopProject = (id: string): Promise<void> => invoke("delete_project", { id });

/** Gives access to the folder of a project the app remembers; undefined when it is gone. */
export async function findDesktopProject(id: string): Promise<FolderAccess | undefined> {
  const path = await invoke<string | null>("find_project", { id });
  return path === null ? undefined : desktopFolder(path);
}

/** Shows the folder of a project in the file manager of the system. */
export const showDesktopProject = (id: string): Promise<void> => invoke("show_project", { id });

/** Opens one of the pages the app knows in the user's browser. */
export const openDesktopPage = (page: string): Promise<void> => invoke("open_page", { page });

/** Gives access to a folder, by its absolute path. */
export function desktopFolder(root: string, maxSize = MAX_SIZE_IN_MEMORY): FolderAccess {
  // Windows takes both separators.
  const absolute = (path: string) => (path === "" ? root : `${root}/${path}`);
  return {
    place: { kind: "desktop", path: root },
    name: root.split(/[\\/]/).findLast((part) => part !== "") ?? root,
    maxSize,
    async readFolder(path) {
      return (await readDir(absolute(path))).map(({ name, isDirectory, isFile, isSymlink }) => ({
        name,
        kind: isSymlink ? "link" : isDirectory ? "folder" : isFile ? "file" : "special",
      }));
    },
    // shortcut: reads images whole each time, read them on demand when projects open slowly.
    async readFile(path, room) {
      const { size } = await lstat(absolute(path));
      if (size > room) {
        throw new ProjectStorageError(
          `Cannot read ${path}: this project is larger than ${maxSize / 1024 ** 2} MiB`,
        );
      }
      return new Blob([await readFile(absolute(path))]);
    },
    async writeFile(path, content) {
      // Written apart, then moved: a crash of the app or a full disk never leaves half a file.
      // A new file each time: one already there could be a link to another file.
      const temporary = absolute(`${LOCAL_FOLDER}/save-${createId()}.tmp`);
      await mkdir(absolute(LOCAL_FOLDER), { recursive: true });
      try {
        const bytes = new Uint8Array(await content.arrayBuffer());
        await writeFile(temporary, bytes, { createNew: true });
        const parent = path.split("/").slice(0, -1).join("/");
        if (parent !== "") await mkdir(absolute(parent), { recursive: true });
        await rename(temporary, absolute(path));
      } catch (error) {
        // The first error matters more than a copy left in a folder Git ignores.
        await remove(temporary).catch(() => undefined);
        throw error;
      }
    },
    removeFile: (path) => remove(absolute(path)),
    // Tauri's plugins reject with the text of the system's error.
    explain: (error) => (typeof error === "string" ? error : undefined),
  };
}

/** Asks before the window closes while `question` gives something to ask. */
export async function askBeforeClosing(question: () => string | undefined): Promise<void> {
  await getCurrentWindow().onCloseRequested(async (event) => {
    const text = question();
    if (text !== undefined && !(await window.confirm(text))) event.preventDefault();
  });
}
