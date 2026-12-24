/**
 * The project being edited (docs/adr/0066): its files as text, changed only by functions
 * that return a new `OpenProject`. What the editor shows comes from loading that text.
 */
import { checkEvents, checkProperties } from "@fennec-wge/cli/project-rules";
import {
  formatProject,
  hasErrors,
  type ImageSettings,
  imageSettingsPath,
  loadProject,
  type Problem,
  type Project,
  sortProblems,
  toCanonicalJson,
} from "@fennec-wge/format";
import {
  type ProjectStorage,
  ProjectStorageError,
  type StorageChanges,
} from "./project-storage.ts";
import { readImageHeader, readProject, type StoredFiles } from "./read-project.ts";

/** A project open in the editor. */
export interface OpenProject {
  readonly storage: ProjectStorage;
  /** The files as they were when the project was opened or last saved. */
  readonly saved: StoredFiles;
  /** The files with the edits made since. */
  readonly current: StoredFiles;
  /** What the files mean, or undefined when one of them cannot be understood. */
  readonly project: Project | undefined;
  readonly problems: readonly Problem[];
}

/** Opens the project a storage holds. */
export async function openProject(storage: ProjectStorage): Promise<OpenProject> {
  const saved = await readProject(storage);
  return withFiles(storage, saved, saved);
}

function withFiles(storage: ProjectStorage, saved: StoredFiles, current: StoredFiles): OpenProject {
  const { project, problems } = loadProject(current.files, checks(current));
  return {
    storage,
    saved,
    current,
    project,
    problems: sortProblems([...current.problems, ...problems]),
  };
}

function checks({ imageHeaders }: StoredFiles) {
  return { checkProperties, checkEvents, imageHeaders };
}

/** Adds an image with its settings, or changes the settings of one the project has. */
export async function setImage(
  open: OpenProject,
  path: string,
  image: Blob,
  settings: ImageSettings,
): Promise<OpenProject> {
  const { files, images, imageHeaders, problems } = open.current;
  // toCanonicalJson takes any JSON value, which an interface without index signature is not.
  const text = toCanonicalJson({
    ...settings,
    grid: settings.grid === null ? null : { ...settings.grid },
  });
  return withFiles(open.storage, open.saved, {
    files: new Map(files).set(path, "").set(imageSettingsPath(path), text),
    images: new Map(images).set(path, image),
    imageHeaders: new Map(imageHeaders).set(path, await readImageHeader(image)),
    problems,
  });
}

/** Tells whether there are edits that are not saved yet. */
export function hasUnsavedChanges({ saved, current }: OpenProject): boolean {
  return (
    current !== saved &&
    (differ(saved.files, current.files) || differ(saved.images, current.images))
  );
}

function differ<T>(before: ReadonlyMap<string, T>, after: ReadonlyMap<string, T>): boolean {
  return (
    before.size !== after.size || [...after].some(([path, value]) => before.get(path) !== value)
  );
}

/** Tells whether an error that saving cannot fix prevents it, as for `fennec format`. */
export function isBlocked({ project, problems }: OpenProject): boolean {
  return (
    project === undefined ||
    problems.some((problem) => problem.severity === "error" && !problem.fixable)
  );
}

/** Tells whether saving would do something: write edits, or fix what `fennec format` fixes. */
export function canSave(open: OpenProject): boolean {
  return (
    !isBlocked(open) &&
    (hasUnsavedChanges(open) || open.problems.some((problem) => problem.fixable))
  );
}

/**
 * Saves the project in canonical form, writing only the files that change, then opens what
 * was written. Refuses to overwrite a file that something else changed in the meantime.
 */
export async function saveProject(open: OpenProject): Promise<OpenProject> {
  const { storage, saved, current } = open;
  const formatted = formatProject(current.files, checks(current));
  if (!formatted.ok || hasErrors(current.problems)) {
    throw new ProjectStorageError("Fix the errors of the project first, then save it");
  }
  const text = new Map([...current.files, ...formatted.write]);
  for (const path of formatted.remove) text.delete(path);

  const write = new Map<string, Blob>();
  // Images first: a settings file without its image is an error, the reverse is not.
  for (const [path, image] of current.images) {
    if (saved.images.get(path) !== image) write.set(path, image);
  }
  for (const [path, content] of text) {
    if (!current.images.has(path) && saved.files.get(path) !== content) {
      write.set(path, new Blob([content]));
    }
  }
  const remove = [...saved.files.keys()].filter((path) => !text.has(path));
  if (write.size > 0 || remove.length > 0) {
    const now = await storage.list();
    refuseCaseClashes(write.keys(), now.keys());
    await refuseOutsideChanges(open, { write, remove }, now);
    // A save that failed halfway may have removed some already.
    await storage.apply({ write, remove: remove.filter((path) => now.has(path)) });
  }
  return openProject(storage);
}

/**
 * On Windows and macOS, `Coin.object.json` and `coin.object.json` are one file: writing one
 * would replace the other. Refuses to write next to a file or folder that differs by case.
 */
function refuseCaseClashes(written: Iterable<string>, stored: Iterable<string>): void {
  const present = new Set([...stored].flatMap(withFolders));
  const byLowerCase = new Map([...present].map((path) => [path.toLowerCase(), path]));
  for (const path of [...written].flatMap(withFolders)) {
    const other = byLowerCase.get(path.toLowerCase());
    if (other === undefined || present.has(path)) continue;
    throw new ProjectStorageError(
      `Cannot save: rename ${other} to ${path} first, then open the project again. Some systems take them for the same file`,
    );
  }
}

/** A path and the folders it is in: `a/b/c` → `a`, `a/b`, `a/b/c`. */
function withFolders(path: string): string[] {
  const parts = path.split("/");
  return parts.map((_, index) => parts.slice(0, index + 1).join("/"));
}

/**
 * Compares the files about to change with what the storage holds now. A file that already
 * has its new content is fine: a save that failed halfway can be tried again.
 */
async function refuseOutsideChanges(
  open: OpenProject,
  changes: StorageChanges,
  now: ReadonlyMap<string, Blob>,
): Promise<void> {
  for (const path of [...changes.write.keys(), ...changes.remove]) {
    const found = now.get(path);
    const planned = changes.write.get(path);
    if (await sameContent(found, planned)) continue;
    const text = open.saved.files.get(path);
    const before =
      open.saved.images.get(path) ?? (text === undefined ? undefined : new Blob([text]));
    if (await sameContent(found, before)) continue;
    throw new ProjectStorageError(
      `Cannot save: ${path} was changed outside the editor since the project was opened. Open the project again to get that change; the edits made here will be lost`,
    );
  }
}

async function sameContent(a: Blob | undefined, b: Blob | undefined): Promise<boolean> {
  if (a === undefined || b === undefined) return a === b;
  if (a.size !== b.size) return false;
  const [left, right] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
  const other = new Uint8Array(right);
  return new Uint8Array(left).every((byte, index) => byte === other[index]);
}
