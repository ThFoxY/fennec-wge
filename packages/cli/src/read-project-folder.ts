/**
 * Reads a project folder into a file map for `@fennec-wge/format`, which never touches the
 * disk itself.
 *
 * Safety rules: the walk goes only as deep as the format allows and never follows a symbolic
 * link or junction, so a project cannot make Fennec read files outside it or loop forever;
 * the number of entries and the size of files are capped; files the format does not use are
 * listed but never read. Of an image, only its first bytes are read, for its size.
 */
import {
  closeSync,
  constants,
  type Dirent,
  fstatSync,
  opendirSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
} from "node:fs";
import { join, resolve } from "node:path";
import {
  ASSETS_FOLDER,
  classifyPath,
  createProblem,
  GENERATED_FILES,
  IMAGE_HEADER_BYTES,
  MANIFEST_PATH,
  MAX_JSON_LENGTH,
  type Problem,
  ProblemList,
  REPLAYS_FOLDER,
  SHARED_FUNCTIONS_PATH,
} from "@fennec-wge/format";
import { fileSystem, ProjectFolderError } from "./file-system.ts";

/** The files read from a project folder, and problems found while reading them. */
export interface ReadResult {
  /**
   * Text of each file, by project path. An image, or a file in `objects/` or `scenes/` that
   * the format does not use, is listed with empty text: its content is never read. Other
   * files in `assets/`, such as sounds, are left out.
   */
  readonly files: Map<string, string>;
  /** The first bytes of each image, by project path, where its size is written. */
  readonly imageHeaders: Map<string, Uint8Array>;
  readonly problems: readonly Problem[];
}

/** Limits that keep a huge or hostile project from hanging the CLI or using all memory. */
export interface ReadLimits {
  /** Most files and folders listed in the whole project. */
  readonly maxEntries: number;
  /** Largest project file read, in bytes. */
  readonly maxFileSize: number;
  /** Most bytes read from all project files together. */
  readonly maxTotalSize: number;
}

/** The limits `fennec` uses: 100,000 entries, 32 MiB per file (the parser's limit), 256 MiB. */
export const DEFAULT_READ_LIMITS: ReadLimits = {
  maxEntries: 100_000,
  maxFileSize: MAX_JSON_LENGTH,
  maxTotalSize: 256 * 1024 * 1024,
};

/** How many folder levels `assets/` may have, counting `assets/` itself. */
export const MAX_ASSET_LEVELS = 16;

/** Folders that hold project files, and how many folder levels each may have. */
const PROJECT_FOLDERS: ReadonlyMap<string, number> = new Map([
  ["objects", 1],
  ["scenes", 2],
  [REPLAYS_FOLDER, 1],
  [ASSETS_FOLDER, MAX_ASSET_LEVELS],
]);

/** Every name the CLI reads at the top of a project folder. */
const TOP_LEVEL_NAMES: readonly string[] = [
  MANIFEST_PATH,
  SHARED_FUNCTIONS_PATH,
  ...GENERATED_FILES,
  ...PROJECT_FOLDERS.keys(),
];

/** On POSIX, refuses to open a symbolic link; Windows has no such flag. */
const NO_FOLLOW = constants.O_NOFOLLOW ?? 0;

/** Options of `readProjectFolder`. */
export interface ReadOptions {
  /** Limits on what is read; `DEFAULT_READ_LIMITS` when left out. */
  readonly limits?: ReadLimits;
  /** How messages name the folder, such as the path the user typed; the path when left out. */
  readonly name?: string;
}

/**
 * Reads the project files of a folder: `fennec.json`, the generated Git files, the files
 * in `objects/`, `scenes/` and `replays/`, the image settings files in `assets/`, and the first bytes
 * of each image. Names must match exactly, with the same case on every OS.
 * Symbolic links are reported, never followed. Files that are not valid UTF-8 are reported
 * and loaded with replacement characters, so the other checks stay accurate.
 */
export function readProjectFolder(folder: string, options: ReadOptions = {}): ReadResult {
  const limits = options.limits ?? DEFAULT_READ_LIMITS;
  const name = options.name ?? folder;
  const root = resolve(folder);
  const stats = fileSystem(`read ${name}`, () => statSync(root, { throwIfNoEntry: false }));
  if (stats?.isDirectory() !== true) throw new ProjectFolderError(`${name} is not a folder`);
  const list = folderLister(root, limits.maxEntries);
  const top = list("");
  const manifest = top.find((entry) => entry.name === MANIFEST_PATH);
  if (manifest?.isSymbolicLink() === true) {
    throw new ProjectFolderError(
      `${name}/${MANIFEST_PATH} is a symbolic link; Fennec does not follow links`,
    );
  }
  if (manifest?.isFile() !== true) {
    throw new ProjectFolderError(`${name} has no ${MANIFEST_PATH}, so it is not a Fennec project`);
  }

  const problems = new ProblemList();
  const paths: string[] = [];
  const visit = (entry: Dirent, path: string, levels: number): void => {
    if (entry.isSymbolicLink()) {
      problems.add(linkProblem(path));
    } else if (entry.isFile()) {
      paths.push(path);
    } else if (entry.isDirectory() && levels > 0) {
      for (const child of list(path)) visit(child, `${path}/${child.name}`, levels - 1);
    } else {
      problems.add(
        createProblem(
          "unknown-file",
          { file: path },
          "This is not part of the Fennec project format; Fennec ignores it and what it holds",
        ),
      );
    }
  };
  for (const entry of top) {
    if (TOP_LEVEL_NAMES.includes(entry.name)) {
      visit(entry, entry.name, PROJECT_FOLDERS.get(entry.name) ?? 0);
      continue;
    }
    const expected = TOP_LEVEL_NAMES.find(
      (name) => name.toLowerCase() === entry.name.toLowerCase(),
    );
    if (expected !== undefined) {
      problems.add(
        createProblem(
          "unknown-file",
          { file: entry.name },
          `Fennec ignores this; rename it to ${expected} (names are case-sensitive)`,
        ),
      );
    }
  }

  const files = new Map<string, string>();
  const imageHeaders = new Map<string, Uint8Array>();
  const strict = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const lenient = new TextDecoder("utf-8", { ignoreBOM: true });
  let budget = limits.maxTotalSize;
  for (const path of paths.sort()) {
    const { kind } = classifyPath(path);
    if (kind === "other") continue;
    if (kind === "unknown" || kind === "image") {
      files.set(path, "");
      if (kind === "image") {
        const header = readProjectFile(root, path, limits, budget, IMAGE_HEADER_BYTES);
        budget -= header.length;
        imageHeaders.set(path, header);
      }
      continue;
    }
    const bytes = readProjectFile(root, path, limits, budget);
    budget -= bytes.length;
    try {
      files.set(path, strict.decode(bytes));
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      files.set(path, lenient.decode(bytes));
      problems.add(
        createProblem("unreadable-file", { file: path }, "This file is not valid UTF-8 text"),
      );
    }
  }
  return { files, imageHeaders, problems: problems.toArray() };
}

/**
 * Returns a function that lists a folder of the project, sorted by name, and counts every
 * entry, so that the whole read stops past `maxEntries`.
 */
function folderLister(root: string, maxEntries: number): (path: string) => Dirent[] {
  let count = 0;
  return (path) => {
    const absolute = path === "" ? root : join(root, ...path.split("/"));
    return fileSystem(`read the folder ${path === "" ? "." : path}`, () => {
      const folder = opendirSync(absolute);
      const entries: Dirent[] = [];
      try {
        for (let entry = folder.readSync(); entry !== null; entry = folder.readSync()) {
          count++;
          if (count > maxEntries) {
            throw new ProjectFolderError(
              `This project has more than ${maxEntries} files and folders; Fennec stops reading here`,
            );
          }
          entries.push(entry);
        }
      } finally {
        folder.closeSync();
      }
      return entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    });
  };
}

/**
 * Reads a file without following a link, refusing files over the size limits. With `head`,
 * reads only its first `head` bytes, and the size limits apply to those.
 */
function readProjectFile(
  root: string,
  path: string,
  limits: ReadLimits,
  budget: number,
  head?: number,
): Buffer {
  return fileSystem(`read ${path}`, () => {
    const descriptor = openSync(join(root, ...path.split("/")), constants.O_RDONLY | NO_FOLLOW);
    try {
      const stats = fstatSync(descriptor);
      if (!stats.isFile()) {
        throw new ProjectFolderError(`Cannot read ${path}: it is not a regular file`);
      }
      const size = Math.min(stats.size, head ?? stats.size);
      if (size > limits.maxFileSize) {
        throw new ProjectFolderError(
          `Cannot read ${path}: it is larger than ${formatSize(limits.maxFileSize)}, the limit for a project file`,
        );
      }
      if (size > budget) {
        throw new ProjectFolderError(
          `Cannot read ${path}: the project files are larger than ${formatSize(limits.maxTotalSize)} in all`,
        );
      }
      if (head === undefined) return readFileSync(descriptor);
      const bytes = Buffer.alloc(size);
      return bytes.subarray(0, readSync(descriptor, bytes, 0, size, 0));
    } finally {
      closeSync(descriptor);
    }
  });
}

function formatSize(bytes: number): string {
  const mebibytes = bytes / 1024 / 1024;
  return Number.isInteger(mebibytes) ? `${mebibytes} MiB` : `${bytes} bytes`;
}

function linkProblem(path: string): Problem {
  return createProblem(
    "unreadable-file",
    { file: path },
    "This is a symbolic link; Fennec does not follow links inside a project",
  );
}
