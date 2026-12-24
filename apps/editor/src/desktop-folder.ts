/**
 * What the desktop app adds to the editor (docs/adr/0068): folders on disk, through Tauri's
 * plugins, and a question before the window closes. Loaded only in the desktop app.
 */
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { lstat, mkdir, readDir, readFile, remove, rename, writeFile } from "@tauri-apps/plugin-fs";
import type { FolderAccess } from "./folder-storage.ts";
import { ProjectStorageError } from "./project-storage.ts";

/** Largest file read, in bytes: an image is held whole in memory. */
const MAX_FILE_SIZE = 256 * 1024 * 1024;

/** Where a file is written before it takes its place: Git ignores `.fennec/`. */
const LOCAL_FOLDER = ".fennec";
const TEMPORARY_FILE = `${LOCAL_FOLDER}/save.tmp`;

/** Lets the user pick a folder, the only one the app may then read and write. */
export async function pickDesktopFolder(): Promise<FolderAccess | undefined> {
  const root = await open({ directory: true, recursive: true, title: "Open a Fennec project" });
  return root === null ? undefined : desktopFolder(root);
}

/** Gives access to a folder, by its absolute path. */
export function desktopFolder(root: string): FolderAccess {
  // Windows takes both separators.
  const absolute = (path: string) => (path === "" ? root : `${root}/${path}`);
  return {
    name: root.split(/[\\/]/).findLast((part) => part !== "") ?? root,
    async readFolder(path) {
      return (await readDir(absolute(path))).map(({ name, isDirectory, isSymlink }) => ({
        name,
        kind: isSymlink ? "link" : isDirectory ? "folder" : "file",
      }));
    },
    // shortcut: reads images whole each time, read them on demand when projects open slowly.
    async readFile(path) {
      const { size } = await lstat(absolute(path));
      if (size > MAX_FILE_SIZE) {
        throw new ProjectStorageError(`Cannot read ${path}: it is larger than 256 MiB`);
      }
      return new Blob([await readFile(absolute(path))]);
    },
    async writeFile(path, content) {
      // Written apart, then moved: a crash or a full disk never leaves half a file.
      await mkdir(absolute(LOCAL_FOLDER), { recursive: true });
      try {
        await writeFile(absolute(TEMPORARY_FILE), new Uint8Array(await content.arrayBuffer()));
        const parent = path.split("/").slice(0, -1).join("/");
        if (parent !== "") await mkdir(absolute(parent), { recursive: true });
        await rename(absolute(TEMPORARY_FILE), absolute(path));
      } catch (error) {
        // The first error matters more than a copy left in a folder Git ignores.
        await remove(absolute(TEMPORARY_FILE)).catch(() => undefined);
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
