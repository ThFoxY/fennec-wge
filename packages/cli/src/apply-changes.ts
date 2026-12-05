/**
 * Applies the changes planned by `formatProject` to a project folder, all or nothing.
 *
 * 1. Every path is checked first: inside the folder, no symbolic link, right kind of entry.
 * 2. New files are written into a work folder, `.fennec/format-XXXX/new/`.
 * 3. Files to remove, then files to replace, are moved into `.fennec/format-XXXX/old/`,
 *    keeping their project paths.
 * 4. New files are moved into place.
 *
 * Moves within one disk are atomic, and each step records how to undo it: if a step fails,
 * the steps done so far are undone in reverse order. If even that fails, the previous files
 * stay in the work folder, under the same paths as in the project.
 */
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { checkTarget, fileSystem, ProjectFolderError, toProjectPath } from "./file-system.ts";

/** Changes to make in a project folder. Paths are project paths, with `/`. */
export interface FolderChanges {
  readonly write: ReadonlyMap<string, string>;
  readonly remove: readonly string[];
}

/** What applying changes left to say, once every change was made. */
export interface ApplyResult {
  /** Problems that did not stop the changes, such as a work folder that could not be deleted. */
  readonly warnings: readonly string[];
}

/** Local folder of Fennec, ignored by Git; holds the work folder during `fennec format`. */
const LOCAL_FOLDER = ".fennec";

/**
 * Applies changes to a project folder: the folder ends up either fully changed or, if a
 * step fails, unchanged. Throws a `ProjectFolderError` saying what failed.
 */
export function applyChanges(folder: string, changes: FolderChanges): ApplyResult {
  const root = resolve(folder);
  for (const path of changes.remove) checkTarget(root, path, "remove");
  for (const path of changes.write.keys()) checkTarget(root, path, "write");
  if (changes.write.size === 0 && changes.remove.length === 0) return { warnings: [] };

  const work = createWorkFolder(root);
  const workName = toProjectPath(root, work);
  const undo: (() => void)[] = [];
  const steps = new Steps(root, work, undo);
  try {
    for (const [path, text] of changes.write) steps.stage(path, text);
    for (const path of changes.remove) steps.park(path);
    for (const path of new Set(changes.remove.map(parentOf))) steps.removeEmptyFolders(path);
    for (const path of changes.write.keys()) {
      if (exists(root, path)) steps.park(path);
    }
    for (const path of changes.write.keys()) steps.place(path);
  } catch (error) {
    const undone = undoAll(undo);
    if (undone) {
      try {
        rmSync(work, { recursive: true, force: true });
      } catch {
        // Only copies are left in it, and Git ignores .fennec/: the real error matters more.
      }
    }
    if (!(error instanceof ProjectFolderError)) throw error;
    throw new ProjectFolderError(
      undone
        ? `${error.message}. Nothing was changed`
        : `${error.message}. Fennec could not undo every change: the previous files are in ${workName}/old/`,
    );
  }
  try {
    fileSystem(`delete ${workName}`, () => rmSync(work, { recursive: true, force: true }));
  } catch (error) {
    if (!(error instanceof ProjectFolderError)) throw error;
    // Every change is made: a leftover work folder must not turn success into failure.
    return {
      warnings: [
        `${error.message}. Every change was made; delete that folder yourself (Git ignores it)`,
      ],
    };
  }
  return { warnings: [] };
}

/** The steps of `applyChanges`; each one records how to undo itself. */
class Steps {
  private readonly root: string;
  private readonly work: string;
  private readonly undo: (() => void)[];
  private readonly workName: string;

  constructor(root: string, work: string, undo: (() => void)[]) {
    this.root = root;
    this.work = work;
    this.undo = undo;
    this.workName = toProjectPath(root, work);
  }

  /** Writes a new file into the work folder. */
  stage(path: string, text: string): void {
    const staged = this.inWork("new", path);
    fileSystem(`write ${this.workName}/new/${path}`, () => {
      mkdirSync(dirname(staged), { recursive: true });
      writeFileSync(staged, text, { encoding: "utf8", flag: "wx" });
    });
  }

  /** Moves a file of the project into the work folder. */
  park(path: string): void {
    const source = this.inProject(path);
    const parked = this.inWork("old", path);
    fileSystem(`move ${path} into ${this.workName}`, () => {
      mkdirSync(dirname(parked), { recursive: true });
      renameSync(source, parked);
    });
    this.undo.push(() => renameSync(parked, source));
  }

  /** Moves a staged file into place, creating its folders and fixing their case. */
  place(path: string): void {
    const target = this.inProject(path);
    this.matchFolderCase(parentOf(path));
    fileSystem(`write ${path}`, () => {
      const parent = dirname(target);
      const created = firstMissingFolder(parent);
      mkdirSync(parent, { recursive: true });
      if (created !== undefined) this.undo.push(() => removeFoldersUpTo(parent, created));
      renameSync(this.inWork("new", path), target);
    });
    this.undo.push(() => renameSync(target, this.inWork("new", path)));
  }

  /** Removes a folder emptied by the removals, and its emptied parents, above top level. */
  removeEmptyFolders(path: string): void {
    let current = path;
    while (current.includes("/")) {
      const absolute = this.inProject(current);
      const name = current;
      const empty = fileSystem(`read the folder ${name}`, () => {
        const stats = lstatSync(absolute, { throwIfNoEntry: false });
        return stats?.isDirectory() === true && readdirSync(absolute).length === 0;
      });
      if (!empty) return;
      fileSystem(`remove the empty folder ${name}`, () => rmdirSync(absolute));
      this.undo.push(() => mkdirSync(absolute));
      current = parentOf(current);
    }
  }

  /**
   * Renames a folder on the way to `path` whose name differs only by case, such as
   * `scenes/Level-1` for `scenes/level-1`, so the files it still holds move with it and
   * every OS gives the same result. A folder with the exact name is always kept.
   */
  private matchFolderCase(path: string): void {
    const parts = path.split("/");
    for (let index = 0; index < parts.length; index++) {
      const parent = this.inProject(parts.slice(0, index).join("/"));
      const name = parts[index] ?? "";
      const names = fileSystem(`read the folder ${toProjectPath(this.root, parent)}`, () =>
        lstatSync(parent, { throwIfNoEntry: false })?.isDirectory() === true
          ? readdirSync(parent)
          : [],
      );
      if (names.includes(name)) continue;
      const variant = names.find((other) => other.toLowerCase() === name.toLowerCase());
      if (variant === undefined) return;
      const from = join(parent, variant);
      const to = join(parent, name);
      const through = this.inWork("rename", String(this.undo.length));
      const renamed = fileSystem(`rename ${toProjectPath(this.root, from)} to ${name}`, () => {
        if (!lstatSync(from).isDirectory()) return false;
        renameThrough(from, through, to);
        return true;
      });
      if (renamed) this.undo.push(() => renameThrough(to, through, from));
      return;
    }
  }

  private inProject(path: string): string {
    return path === "" ? this.root : join(this.root, ...path.split("/"));
  }

  private inWork(area: string, path: string): string {
    return join(this.work, area, ...path.split("/"));
  }
}

function createWorkFolder(root: string): string {
  const local = join(root, LOCAL_FOLDER);
  const stats = fileSystem(`inspect ${LOCAL_FOLDER}`, () =>
    lstatSync(local, { throwIfNoEntry: false }),
  );
  if (stats !== undefined && (stats.isSymbolicLink() || !stats.isDirectory())) {
    throw new ProjectFolderError(`Cannot use ${LOCAL_FOLDER}: it must be a folder, not a link`);
  }
  return fileSystem(`create a folder in ${LOCAL_FOLDER}`, () => {
    mkdirSync(local, { recursive: true });
    return mkdtempSync(join(local, "format-"));
  });
}

/** Runs every undo step, last first. Returns false if one of them failed. */
function undoAll(undo: readonly (() => void)[]): boolean {
  let undone = true;
  for (const step of [...undo].reverse()) {
    try {
      step();
    } catch {
      // Keep going: each step left undone keeps its files in the work folder.
      undone = false;
    }
  }
  return undone;
}

/** Renames in two moves, so a change of case works on case-insensitive disks. */
function renameThrough(from: string, through: string, to: string): void {
  mkdirSync(dirname(through), { recursive: true });
  renameSync(from, through);
  renameSync(through, to);
}

/**
 * The highest folder that `mkdirSync(folder, { recursive: true })` will create, or undefined
 * if `folder` exists. Found by hand: on Windows, `mkdirSync` returns it in another form.
 */
function firstMissingFolder(folder: string): string | undefined {
  let missing: string | undefined;
  let current = folder;
  while (lstatSync(current, { throwIfNoEntry: false }) === undefined) {
    missing = current;
    current = dirname(current);
  }
  return missing;
}

/** Removes `folder` and its parents up to `created`, the highest folder made for it. */
function removeFoldersUpTo(folder: string, created: string): void {
  let current = folder;
  for (;;) {
    rmdirSync(current);
    if (current === created) return;
    current = dirname(current);
  }
}

function exists(root: string, path: string): boolean {
  return fileSystem(
    `inspect ${path}`,
    () => lstatSync(join(root, ...path.split("/")), { throwIfNoEntry: false }) !== undefined,
  );
}

function parentOf(path: string): string {
  const index = path.lastIndexOf("/");
  return index === -1 ? "" : path.slice(0, index);
}
