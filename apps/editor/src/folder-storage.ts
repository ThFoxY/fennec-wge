/**
 * A project folder on disk, whatever gives access to it: the browser or the desktop app.
 */
import {
  DEFAULT_READ_LIMITS,
  isProjectName,
  MAX_ASSET_LEVELS,
} from "@fennec-wge/cli/project-rules";
import { classifyPath } from "@fennec-wge/format";
import {
  type ProjectLocation,
  type ProjectStorage,
  ProjectStorageError,
} from "./project-storage.ts";
import type { ProjectPlace } from "./recent-projects.ts";

/** Something a folder holds. */
export interface FolderEntry {
  readonly name: string;
  /** `special` is anything else, such as a pipe, which could be read without end. */
  readonly kind: "file" | "folder" | "link" | "special";
}

/** The calls to the disk a project folder needs, with paths inside it, separated by `/`. */
export interface FolderAccess {
  /** The folder's name, for messages. */
  readonly name: string;
  readonly place: ProjectPlace;
  /** Lists a folder; `""` is the project folder itself. */
  readFolder(path: string): Promise<readonly FolderEntry[]>;
  /** Reads a file. One read whole in memory fails when it is larger than `room`, in bytes. */
  readFile(path: string, room: number): Promise<Blob>;
  /** Most bytes all the files may hold; `Infinity` when they stay on the disk. */
  readonly maxSize: number;
  /** Replaces a file whole, or creates it with its folders. */
  writeFile(path: string, content: Blob): Promise<void>;
  removeFile(path: string): Promise<void>;
  /** Why a call failed, for the user; undefined for an error that is a bug. */
  explain(error: unknown): string | undefined;
}

/** The folders a file is in: `a/b/c` → `a`, `a/b`. */
function foldersOf(path: string): string[] {
  const parts = path.split("/").slice(0, -1);
  return parts.map((_, index) => parts.slice(0, index + 1).join("/"));
}

/** Runs calls to the disk; their errors become messages for the user. */
function diskOf(access: FolderAccess) {
  return async <T>(action: string, call: () => Promise<T>): Promise<T> => {
    try {
      return await call();
    } catch (error) {
      const reason = access.explain(error);
      if (reason === undefined) throw error;
      throw new ProjectStorageError(`Cannot ${action}: ${reason}`, { cause: error });
    }
  };
}

/** Gives a folder that holds projects, whose names only are read. */
export function folderLocation(
  access: FolderAccess,
  path: string,
  createFolder: (name: string) => Promise<FolderAccess>,
): ProjectLocation {
  const disk = diskOf(access);
  const list = async () => {
    const entries = await disk(`read the folder ${path}`, () => access.readFolder(""));
    return new Set(entries.map(({ name }) => name.toLowerCase()));
  };
  const separator = path.includes("\\") ? "\\" : "/";
  const pathOf = (slug: string) => `${path.replace(/[\\/]$/, "")}${separator}${slug}`;
  return {
    path,
    pathOf,
    list,
    async create(slug) {
      // Another program may have made it since the names were read.
      if ((await list()).has(slug)) {
        throw new ProjectStorageError(`${pathOf(slug)} already exists`);
      }
      return folderStorage(await disk(`create ${pathOf(slug)}`, () => createFolder(slug)));
    },
  };
}

/** Gives the project in a folder. */
export function folderStorage(access: FolderAccess): ProjectStorage {
  const disk = diskOf(access);
  /**
   * Refuses to write in a folder whose name differs only by case, such as `Scenes`: Windows and
   * macOS would use it, and Fennec would not find the files. `list` leaves out empty folders.
   */
  const refuseOtherCase = async (paths: Iterable<string>): Promise<void> => {
    const missing = new Set<string>();
    // Each folder comes after the one it is in.
    for (const folder of new Set([...paths].flatMap(foldersOf))) {
      const parts = folder.split("/");
      const name = parts.pop() ?? "";
      const parent = parts.join("/");
      if (!missing.has(parent)) {
        const where = parent || access.name;
        const entries = await disk(`read the folder ${where}`, () => access.readFolder(parent));
        if (entries.some((entry) => entry.name === name)) continue;
        const other = entries.find((entry) => entry.name.toLowerCase() === name.toLowerCase());
        if (other !== undefined) {
          throw new ProjectStorageError(
            `Cannot save: in ${where}, rename ${other.name} to ${name} first, then save again. Some systems take them for the same folder`,
          );
        }
      }
      missing.add(folder);
    }
  };
  return {
    name: access.name,
    place: access.place,
    saveLabel: "Save",
    async list() {
      const files = new Map<string, Blob>();
      let count = 0;
      let room = access.maxSize;
      const visit = async (folder: string, levels: number): Promise<void> => {
        const entries = await disk(`read the folder ${folder || access.name}`, () =>
          access.readFolder(folder),
        );
        for (const { name, kind } of entries) {
          // The rest of the folder, such as .git and node_modules, is not Fennec's to read.
          if (folder === "" && !isProjectName(name)) continue;
          count++;
          if (count > DEFAULT_READ_LIMITS.maxEntries) {
            throw new ProjectStorageError(
              `This project has more than ${DEFAULT_READ_LIMITS.maxEntries} files and folders`,
            );
          }
          const path = folder === "" ? name : `${folder}/${name}`;
          if (kind === "link") {
            throw new ProjectStorageError(
              `Cannot open the project: ${path} is a symbolic link, and Fennec does not follow links`,
            );
          }
          if (kind === "special") {
            throw new ProjectStorageError(
              `Cannot open the project: ${path} is neither a file nor a folder`,
            );
          }
          if (kind === "folder") {
            if (levels > 0) await visit(path, levels - 1);
          } else if (classifyPath(path).kind === "other") {
            // Listed for its name only: a sound can be large, and nothing reads it yet.
            files.set(path, new Blob());
          } else {
            const content = await disk(`read ${path}`, () => access.readFile(path, room));
            room -= content.size;
            files.set(path, content);
          }
        }
      };
      // One level more than the format allows, so files placed too deep are reported.
      await visit("", MAX_ASSET_LEVELS + 1);
      return files;
    },
    async apply({ write, remove }) {
      await refuseOtherCase(write.keys());
      for (const [path, content] of write) {
        await disk(`write ${path}`, () => access.writeFile(path, content));
      }
      for (const path of remove) await disk(`remove ${path}`, () => access.removeFile(path));
    },
  };
}
