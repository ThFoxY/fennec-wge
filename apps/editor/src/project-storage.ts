/**
 * Where a project's files are kept (docs/adr/0067): a folder on disk, in a browser or in the
 * desktop app, or a zip file. The rest of the editor only knows this interface.
 */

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

/** Thrown when a project cannot be read or saved, with a message for the user. */
export class ProjectStorageError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ProjectStorageError";
  }
}
