/**
 * Display names, folders and slugs (docs/adr/0036).
 */

/** Longest display name, in UTF-16 code units. */
export const MAX_NAME_LENGTH = 64;

/**
 * Turns a display name into the slug used in file names: ASCII lower-case kebab-case.
 * `PlayerShip` → `player-ship`, `Level 1` → `level-1`, `Épée` → `epee`.
 */
export function toSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Explains why a label (layer or project name) is invalid, or returns undefined if it is
 * valid: 1 to 64 characters, no control characters, no space at either end.
 */
export function labelError(label: string): string | undefined {
  if (label.length === 0) return "must not be empty";
  if (label.length > MAX_NAME_LENGTH) return `must be at most ${MAX_NAME_LENGTH} characters long`;
  if (label.trim() !== label) return "must not start or end with a space";
  if (/\p{Cc}/u.test(label)) return "must not contain control characters such as line breaks";
  return undefined;
}

/**
 * Explains why the name of an object or scene is invalid, or returns undefined if it is
 * valid: a valid label that gives a non-empty slug, since the name gives the file name.
 */
export function nameError(name: string): string | undefined {
  const error = labelError(name);
  if (error !== undefined) return error;
  const slug = toSlug(name);
  if (slug === "") return "must contain at least one Latin letter or digit";
  if (WINDOWS_RESERVED_NAMES.test(slug)) {
    return `gives the file name "${slug}", which Windows reserves; choose another name`;
  }
  return undefined;
}

/**
 * Explains why a slug, the name of a project's folder and repository, is invalid, or returns
 * undefined if it is valid (docs/adr/0083).
 */
export function slugError(slug: string): string | undefined {
  if (slug === "") return "must not be empty";
  if (slug.length > MAX_NAME_LENGTH) return `must be at most ${MAX_NAME_LENGTH} characters long`;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return "takes only a to z, 0 to 9, and single hyphens between them";
  }
  if (WINDOWS_RESERVED_NAMES.test(slug)) return "is a name that Windows reserves";
  return undefined;
}

/** File names Windows cannot create, whatever the extension. */
const WINDOWS_RESERVED_NAMES = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/;

/** Most levels of a folder that has its own file. */
export const MAX_FOLDER_LEVELS = 8;

/**
 * Explains why the path of a folder that has its own file is invalid, or returns undefined if it
 * is valid (docs/adr/0089): each part names a folder or the file, so each is a valid name.
 */
export function folderPathError(path: string): string | undefined {
  if (path === "") return "must not be empty";
  const parts = path.split("/");
  if (parts.length > MAX_FOLDER_LEVELS) return `must have at most ${MAX_FOLDER_LEVELS} levels`;
  for (const part of parts) {
    const error = part === "" ? undefined : nameError(part);
    if (error !== undefined) return `has a part that ${error}`;
  }
  return folderError(path);
}

/**
 * Explains why a resource-tree folder is invalid, or returns undefined if it is valid:
 * `""` for the root, or labels separated by `/`.
 */
export function folderError(folder: string): string | undefined {
  if (folder === "") return undefined;
  for (const segment of folder.split("/")) {
    if (segment === "") return 'must not start or end with "/" or contain "//"';
    const error = labelError(segment);
    if (error !== undefined) return `has a part that ${error}`;
  }
  return undefined;
}
