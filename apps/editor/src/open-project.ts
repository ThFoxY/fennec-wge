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
  MANIFEST_PATH,
  type Problem,
  type Project,
  saveProject as projectFiles,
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
  /**
   * What saves that failed halfway may have left in the storage: the content of each file, or
   * undefined for a file removed.
   */
  readonly attempts: readonly ReadonlyMap<string, Blob | undefined>[];
  /** The files before each edit, the latest last: what undo goes back to (docs/adr/0069). */
  readonly past: readonly StoredFiles[];
  /** The files each undo left, the latest last: what redo goes back to. */
  readonly future: readonly StoredFiles[];
}

/** Most edits that can be undone. */
export const MAX_UNDO_STEPS = 100;

/** Thrown when a save fails while writing: `open` remembers what it may have written. */
export class SaveError extends ProjectStorageError {
  readonly open: OpenProject;

  constructor(open: OpenProject, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = "SaveError";
    this.open = open;
  }
}

/** Opens the project a storage holds. */
export async function openProject(storage: ProjectStorage): Promise<OpenProject> {
  const saved = await readProject(storage);
  return withFiles({ storage, saved, attempts: [], past: [], future: [] }, saved);
}

/** Gives an open project other files, and what they mean. */
export function withFiles(
  from: Omit<OpenProject, "current" | "project" | "problems">,
  current: StoredFiles,
): OpenProject {
  const { project, problems } = loadProject(current.files, checks(current));
  return {
    storage: from.storage,
    saved: from.saved,
    attempts: from.attempts,
    past: from.past,
    future: from.future,
    current,
    project,
    problems: sortProblems([...current.problems, ...problems]),
  };
}

/** Makes an edit: every change to a project goes through here, so that each can be undone. */
function edit(open: OpenProject, current: StoredFiles): OpenProject {
  const past = [...open.past, open.current].slice(-MAX_UNDO_STEPS);
  return withFiles({ ...open, past, future: [] }, current);
}

/**
 * Changes the text of some files, given by their canonical paths, or removes them
 * (`undefined`), as one edit. A project that is not in canonical form gets it first: its files
 * may have other paths. Refuses an edit of a project with errors, or one that would add some.
 * Gives the same project when no file changes: that is not a step to undo.
 */
export function editFiles(
  open: OpenProject,
  changes: ReadonlyMap<string, string | undefined>,
): OpenProject {
  if (isBlocked(open)) {
    throw new ProjectStorageError("Fix the errors of the project first, then change it");
  }
  const files = new Map(open.current.files);
  if (open.problems.some((problem) => problem.fixable)) {
    const { write, remove } = formatProject(files, checks(open.current));
    for (const [path, text] of write) files.set(path, text);
    for (const path of remove) files.delete(path);
  }
  for (const [path, text] of changes) {
    if (text === undefined) files.delete(path);
    else files.set(path, text);
  }
  if (!differ(open.current.files, files)) return open;
  const edited = edit(open, { ...open.current, files });
  const error = edited.problems.find((problem) => problem.severity === "error");
  if (error !== undefined) {
    // The user knows what they just changed, but not which event it breaks.
    const isEvent = error.file.endsWith(".events");
    throw new ProjectStorageError(
      isEvent ? `${error.file}, line ${error.line}: ${error.message}` : error.message,
    );
  }
  return edited;
}

/** Changes what a project holds, as one edit: its files follow, the ones it leaves included. */
export function editProject(open: OpenProject, change: (project: Project) => Project): OpenProject {
  // editFiles refuses a project with errors, and says so. They may be names that clash.
  if (open.project === undefined || isBlocked(open)) return editFiles(open, new Map());
  const { files } = open.current;
  const before = projectFiles(open.project, files);
  const after = projectFiles(change(open.project), files);
  const removed = [...before.keys()].filter((path) => !after.has(path));
  return editFiles(open, new Map([...after, ...removed.map((path) => [path, undefined] as const)]));
}

/** Goes back to the files before the last edit; the same project when there is none. */
export function undo(open: OpenProject): OpenProject {
  const before = open.past.at(-1);
  if (before === undefined) return open;
  const past = open.past.slice(0, -1);
  return withFiles({ ...open, past, future: [...open.future, open.current] }, before);
}

/** Makes the last undone edit again; the same project when there is none. */
export function redo(open: OpenProject): OpenProject {
  const after = open.future.at(-1);
  if (after === undefined) return open;
  const future = open.future.slice(0, -1);
  return withFiles({ ...open, past: [...open.past, open.current], future }, after);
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
  if (images.get(path) === image && files.get(imageSettingsPath(path)) === text) return open;
  return edit(open, {
    files: new Map(files).set(path, "").set(imageSettingsPath(path), text),
    images: new Map(images).set(path, image),
    imageHeaders: new Map(imageHeaders).set(path, await readImageHeader(image)),
    problems,
  });
}

/** Tells whether there are edits that are not saved yet. */
export function hasUnsavedChanges({ saved, current, attempts }: OpenProject): boolean {
  return (
    attempts.length > 0 ||
    (current !== saved &&
      (differ(saved.files, current.files) || differ(saved.images, current.images)))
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
  const { storage, saved, current, attempts } = open;
  const formatted = formatProject(current.files, checks(current));
  if (!formatted.ok || hasErrors(current.problems)) {
    throw new ProjectStorageError("Fix the errors of the project first, then save it");
  }
  const text = new Map([...current.files, ...formatted.write]);
  for (const path of formatted.remove) text.delete(path);

  // A file an earlier try may have changed is written again, even back to its saved content.
  const touched = new Set(attempts.flatMap((attempt) => [...attempt.keys()]));
  const write = new Map<string, Blob>();
  // Images first: a settings file without its image is an error, the reverse is not.
  for (const [path, image] of current.images) {
    if (saved.images.get(path) !== image || touched.has(path)) write.set(path, image);
  }
  for (const [path, content] of text) {
    if (current.images.has(path)) continue;
    if (saved.files.get(path) !== content || touched.has(path)) {
      write.set(path, new Blob([content]));
    }
  }
  const known = new Set([...saved.files.keys(), ...touched]);
  const remove = [...known].filter((path) => !text.has(path));
  if (write.size > 0 || remove.length > 0) {
    const now = await storage.list();
    refuseCaseClashes(open, write.keys(), now.keys());
    await refuseOutsideChanges(open, { write, remove }, now);
    // A save that failed halfway may have removed some already.
    const changes = { write, remove: remove.filter((path) => now.has(path)) };
    try {
      await storage.apply(changes);
    } catch (error) {
      const attempt = new Map<string, Blob | undefined>(write);
      for (const path of remove) attempt.set(path, undefined);
      throw new SaveError({ ...open, attempts: [...attempts, attempt] }, error);
    }
  }
  return keepHistory(open, await openProject(storage), text);
}

/**
 * Gives a project just saved the edits it had. Its images were read again: the edits point to
 * the new ones, as an image that did not change must stay the same value.
 */
async function keepHistory(
  before: OpenProject,
  after: OpenProject,
  expected: ReadonlyMap<string, string>,
): Promise<OpenProject> {
  // Something else changed other files, such as a git pull: undoing would undo that too.
  if (differ(expected, after.saved.files)) return after;
  const steps = [...before.past, ...before.future];
  const renewed = new Map<Blob, Blob>();
  const images = new Map(after.saved.images);
  for (const [path, image] of before.current.images) {
    const read = images.get(path);
    if (read === undefined) continue;
    // Saving a step without this image removes its file, which a browser may read only later:
    // redoing needs a copy.
    const removable = steps.some((step) => !step.images.has(path));
    const kept = removable ? new Blob([await read.arrayBuffer()]) : read;
    images.set(path, kept);
    renewed.set(image, kept);
  }
  // Steps with the same images keep sharing one map, so undoing does not load them again.
  const maps = new Map([[before.current.images, images as ReadonlyMap<string, Blob>]]);
  const renew = (files: StoredFiles): StoredFiles => {
    const map =
      maps.get(files.images) ??
      new Map([...files.images].map(([path, image]) => [path, renewed.get(image) ?? image]));
    maps.set(files.images, map);
    const headers = [...files.imageHeaders].map(
      ([path, header]) => [path, after.saved.imageHeaders.get(path) ?? header] as const,
    );
    return { ...files, images: map, imageHeaders: new Map(headers) };
  };
  const saved = { ...after.saved, images };
  return {
    ...after,
    saved,
    current: saved,
    past: before.past.map(renew),
    future: before.future.map(renew),
  };
}

/** Tells whether a project was never saved: opening it again would find nothing. */
function isNew({ saved }: OpenProject): boolean {
  return !saved.files.has(MANIFEST_PATH);
}

/**
 * On Windows and macOS, `Coin.object.json` and `coin.object.json` are one file: writing one
 * would replace the other. Refuses to write next to a file or folder that differs by case.
 */
function refuseCaseClashes(
  open: OpenProject,
  written: Iterable<string>,
  stored: Iterable<string>,
): void {
  const present = new Set([...stored].flatMap(withFolders));
  const byLowerCase = new Map([...present].map((path) => [path.toLowerCase(), path]));
  for (const path of [...written].flatMap(withFolders)) {
    const other = byLowerCase.get(path.toLowerCase());
    if (other === undefined || present.has(path)) continue;
    throw new ProjectStorageError(
      `Cannot save: rename ${other} to ${path} first, then ${isNew(open) ? "save" : "open the project"} again. Some systems take them for the same file`,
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
    const states = open.attempts.filter((attempt) => attempt.has(path));
    const left = await Promise.all(states.map((state) => sameContent(found, state.get(path))));
    if (left.includes(true)) continue;
    const text = open.saved.files.get(path);
    const before =
      open.saved.images.get(path) ?? (text === undefined ? undefined : new Blob([text]));
    if (await sameContent(found, before)) continue;
    if (isNew(open)) {
      throw new ProjectStorageError(
        `Cannot save: ${path} is now in ${open.storage.name}, but was not when this project was created. Move it away, then save again`,
      );
    }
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
