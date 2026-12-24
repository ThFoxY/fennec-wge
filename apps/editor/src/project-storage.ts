/**
 * Where a project's files are kept (docs/adr/0067): a folder on disk, a zip file, and later
 * the desktop app's file system. The rest of the editor only knows this interface.
 */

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
  /** Lists the files, by project path. Their bytes are read later, only when needed. */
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
