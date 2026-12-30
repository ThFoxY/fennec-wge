/**
 * Where a project's files are kept (docs/adr/0067): a folder on disk, in a browser or in the
 * desktop app, or a zip file. The rest of the editor only knows this interface.
 */

import type { ProjectPlace } from "./recent-projects.ts";

/** Most bytes read whole in memory: a small zip, or files full of zeros, can hold terabytes. */
export const MAX_SIZE_IN_MEMORY = 1024 * 1024 * 1024;

/** Changes to a project's files, by project path with `/`. */
export interface StorageChanges {
  readonly write: ReadonlyMap<string, Blob>;
  readonly remove: readonly string[];
}

/** A place that holds the files of one project. */
export interface ProjectStorage {
  /** What people call it: the name of the folder or of the zip file. */
  readonly name: string;
  /** Where it is, to open it again from the home page. */
  readonly place: ProjectPlace;
  /** What saving does, for the button that saves. */
  readonly saveLabel: string;
  /**
   * Lists the files, by project path. Files the editor does not know, such as sounds, may
   * come empty: only their paths count.
   */
  list(): Promise<ReadonlyMap<string, Blob>>;
  /** Writes, then removes, the files given. Every other file stays as it is. */
  apply(changes: StorageChanges): Promise<void>;
}

/** A folder that holds projects, where the user makes new ones (docs/adr/0084). */
export interface ProjectLocation {
  /** The path of a project in it, for the user: in a browser, only the last folder is known. */
  pathOf(slug: string): string;
  /** Its own path, or its name in a browser. */
  readonly path: string;
  /** The names of what it holds, in lower case: some systems do not tell cases apart. */
  list(): Promise<ReadonlySet<string>>;
  /** Creates the folder of a project. Refuses a name already taken. */
  create(slug: string): Promise<ProjectStorage>;
}

/** Thrown when a project cannot be read or saved, with a message for the user. */
export class ProjectStorageError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ProjectStorageError";
  }
}
