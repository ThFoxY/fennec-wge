/**
 * A project folder on disk, through the File System Access API (Chromium only).
 */
import {
  DEFAULT_READ_LIMITS,
  isProjectName,
  MAX_ASSET_LEVELS,
} from "@fennec-wge/cli/project-rules";
import {
  type ProjectStorage,
  ProjectStorageError,
  type StorageChanges,
} from "./project-storage.ts";

type Folder = FileSystemDirectoryHandle;

/** Short reasons for the errors browsers give most. */
const REASONS: Readonly<Record<string, string>> = {
  InvalidModificationError: "the change is not possible",
  NoModificationAllowedError: "it is in use by another program",
  NotAllowedError: "the browser does not have permission",
  NotFoundError: "it does not exist",
  NotReadableError: "it cannot be read",
  QuotaExceededError: "the disk is full",
  TypeMismatchError: "a file and a folder have the same name",
};

/** Gives access to the project in a folder the user picked. */
export function folderStorage(root: Folder): ProjectStorage {
  return {
    name: root.name,
    saveLabel: "Save",
    async list() {
      const files = new Map<string, Blob>();
      let entries = 0;
      const visit = async (folder: Folder, prefix: string, levels: number): Promise<void> => {
        for await (const [name, handle] of folder.entries()) {
          // The rest of the folder, such as .git and node_modules, is not Fennec's to read.
          if (prefix === "" && !isProjectName(name)) continue;
          entries++;
          if (entries > DEFAULT_READ_LIMITS.maxEntries) {
            throw new ProjectStorageError(
              `This project has more than ${DEFAULT_READ_LIMITS.maxEntries} files and folders`,
            );
          }
          const path = `${prefix}${name}`;
          if (handle.kind === "file") {
            files.set(path, await disk(`read ${path}`, () => handle.getFile()));
          } else if (levels > 0) {
            await visit(handle, `${path}/`, levels - 1);
          }
        }
      };
      // One level more than the format allows, so files placed too deep are reported.
      await disk(`read the folder ${root.name}`, () => visit(root, "", MAX_ASSET_LEVELS + 1));
      return files;
    },
    async apply({ write, remove }: StorageChanges) {
      for (const [path, content] of write) {
        await disk(`write ${path}`, () => writeFile(root, path, content));
      }
      for (const path of remove) {
        await disk(`remove ${path}`, async () => {
          const { folder, name } = await parentOf(root, path);
          await folder.removeEntry(name);
        });
      }
    },
  };
}

/** Replaces a file whole: the browser writes a copy, then swaps it in when it is closed. */
async function writeFile(root: Folder, path: string, content: Blob): Promise<void> {
  const { folder, name } = await parentOf(root, path, true);
  const existed = await folder.getFileHandle(name).then(
    () => true,
    (error: unknown) => {
      if (error instanceof DOMException && error.name === "NotFoundError") return false;
      throw error;
    },
  );
  try {
    const file = await folder.getFileHandle(name, { create: true });
    const stream = await file.createWritable();
    try {
      await stream.write(content);
      await stream.close();
    } catch (error) {
      // Already failed: aborting only drops the browser's copy, and may fail as well.
      await stream.abort().catch(() => undefined);
      throw error;
    }
  } catch (error) {
    // Creating the file left it empty: without it, the next save starts from a clean state.
    if (!existed) await folder.removeEntry(name).catch(() => undefined);
    throw error;
  }
}

async function parentOf(
  root: Folder,
  path: string,
  create = false,
): Promise<{ folder: Folder; name: string }> {
  const parts = path.split("/");
  const name = parts.pop() ?? "";
  let folder = root;
  for (const part of parts) folder = await folder.getDirectoryHandle(part, { create });
  return { folder, name };
}

/** Runs a call to the disk; the browser's error becomes a message for the user. */
async function disk<T>(action: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    const reason = REASONS[error.name] ?? error.message;
    throw new ProjectStorageError(`Cannot ${action}: ${reason}`, { cause: error });
  }
}
