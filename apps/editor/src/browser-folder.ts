/**
 * Access to a folder through the File System Access API (Chromium only).
 */
import type { FolderAccess } from "./folder-storage.ts";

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

/** Gives access to a folder the user picked. */
export function browserFolder(root: Folder): FolderAccess {
  return {
    name: root.name,
    place: { kind: "folder", handle: root },
    maxSize: Number.POSITIVE_INFINITY,
    async readFolder(path) {
      const folder = path === "" ? root : await findFolder(root, path.split("/"));
      const entries: { name: string; kind: "file" | "folder" }[] = [];
      for await (const [name, handle] of folder.entries()) {
        entries.push({ name, kind: handle.kind === "file" ? "file" : "folder" });
      }
      return entries;
    },
    async readFile(path) {
      const { folder, name } = await parentOf(root, path);
      return (await folder.getFileHandle(name)).getFile();
    },
    writeFile: (path, content) => writeFile(root, path, content),
    async removeFile(path) {
      const { folder, name } = await parentOf(root, path);
      await folder.removeEntry(name);
    },
    explain: (error) =>
      error instanceof DOMException ? (REASONS[error.name] ?? error.message) : undefined,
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
  return { folder: await findFolder(root, parts, create), name };
}

async function findFolder(root: Folder, parts: readonly string[], create = false): Promise<Folder> {
  let folder = root;
  for (const part of parts) folder = await folder.getDirectoryHandle(part, { create });
  return folder;
}
