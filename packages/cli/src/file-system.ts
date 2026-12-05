/**
 * File system helpers shared by reading and writing a project folder. Every disk call goes
 * through `fileSystem`, so a disk error becomes a `ProjectFolderError` (exit code 2) with a
 * short reason and a project-relative path, never a stack trace or an absolute path.
 */
import { lstatSync, type Stats } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";

/**
 * Thrown when a folder cannot be used: missing, not a project, unreadable or unwritable.
 * The CLI exits with code 2.
 */
export class ProjectFolderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectFolderError";
  }
}

/** Short reasons for the system error codes people meet most. */
const REASONS: Readonly<Record<string, string>> = {
  EACCES: "permission denied",
  EBUSY: "it is in use by another program",
  EEXIST: "it already exists",
  EISDIR: "it is a folder",
  ELOOP: "it is a symbolic link",
  EMFILE: "too many files are open",
  ENAMETOOLONG: "the path is too long",
  ENOENT: "it does not exist",
  ENOSPC: "the disk is full",
  ENOTDIR: "part of its path is not a folder",
  ENOTEMPTY: "the folder is not empty",
  EPERM: "the operation is not permitted",
  EROFS: "the disk is read-only",
  EXDEV: "it is on another disk",
};

/**
 * Runs a disk call. A system error becomes a `ProjectFolderError` saying which action
 * failed and why; any other error is a bug and is thrown unchanged.
 */
export function fileSystem<T>(action: string, call: () => T): T {
  try {
    return call();
  } catch (error) {
    const code = systemErrorCode(error);
    if (code === undefined) throw error;
    throw new ProjectFolderError(`Cannot ${action}: ${REASONS[code] ?? code}`);
  }
}

function systemErrorCode(error: unknown): string | undefined {
  if (!(error instanceof Error) || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
}

/** Tells whether `target` is strictly inside `root`. Both must be resolved paths. */
export function isInside(root: string, target: string): boolean {
  // A drive root such as C:\ already ends with a separator.
  const prefix = root.endsWith(sep) ? root : root + sep;
  return target.startsWith(prefix);
}

/** Resolves a project path, refusing any path that would leave the folder. */
export function insideFolder(folder: string, path: string): string {
  const root = resolve(folder);
  const target = resolve(root, path);
  if (path.includes("\\") || !isInside(root, target)) {
    throw new ProjectFolderError(`Refusing to write outside the project folder: ${path}`);
  }
  return target;
}

/** A path relative to the project folder, with `/` separators, for messages. */
export function toProjectPath(folder: string, absolute: string): string {
  return relative(folder, absolute).split(sep).join("/") || ".";
}

/**
 * Checks a file that `fennec format` will write or remove, before anything changes. The
 * file and every folder between the project folder and it must be absent or of the right
 * kind (file or folder), and none may be a symbolic link. Returns the absolute path.
 */
export function checkTarget(folder: string, path: string, action: "write" | "remove"): string {
  const root = resolve(folder);
  const target = insideFolder(root, path);
  let current = target;
  while (current !== root) {
    const part = current;
    const name = toProjectPath(root, part);
    const stats = fileSystem(`inspect ${name}`, () => lstatIfPresent(part));
    if (stats?.isSymbolicLink() === true) {
      throw new ProjectFolderError(`Refusing to ${action} through the symbolic link ${name}`);
    }
    if (stats !== undefined && part === target && !stats.isFile()) {
      throw new ProjectFolderError(`Cannot ${action} ${path}: it is not a regular file`);
    }
    if (stats !== undefined && part !== target && !stats.isDirectory()) {
      throw new ProjectFolderError(`Cannot ${action} ${path}: ${name} is not a folder`);
    }
    current = dirname(part);
  }
  return target;
}

/**
 * Stats a path without following a link, or returns undefined when it is absent. On Linux
 * and macOS a path through a file fails with ENOTDIR, where Windows says it does not exist:
 * both count as absent, so `checkTarget` goes on up and names the file in the way.
 */
function lstatIfPresent(path: string): Stats | undefined {
  try {
    return lstatSync(path, { throwIfNoEntry: false });
  } catch (error) {
    if (systemErrorCode(error) === "ENOTDIR") return undefined;
    throw error;
  }
}
