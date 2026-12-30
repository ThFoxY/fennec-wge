/**
 * What the desktop app adds to the editor (docs/adr/0068): folders on disk, through Tauri's
 * plugins, and a question before the window closes. Loaded only in the desktop app.
 */

import { createId } from "@fennec-wge/format";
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

/** Gives access to a folder, by its absolute path. */
export function desktopFolder(root: string, maxSize = MAX_SIZE_IN_MEMORY): FolderAccess {
  // Windows takes both separators.
  const absolute = (path: string) => (path === "" ? root : `${root}/${path}`);
  return {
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
