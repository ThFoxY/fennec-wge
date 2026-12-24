/**
 * Reads a project's files from its storage, with the rules `fennec check` follows.
 */
import {
  DEFAULT_READ_LIMITS,
  isProjectName,
  PROJECT_FOLDERS,
  type ReadLimits,
  TOP_LEVEL_NAMES,
} from "@fennec-wge/cli/project-rules";
import {
  classifyPath,
  createProblem,
  IMAGE_HEADER_BYTES,
  MANIFEST_PATH,
  type Problem,
  ProblemList,
} from "@fennec-wge/format";
import { type ProjectStorage, ProjectStorageError } from "./project-storage.ts";

/** A project's files, as they are in its storage. */
export interface StoredFiles {
  /** Text of each file, by project path; images and unknown files have empty text. */
  readonly files: ReadonlyMap<string, string>;
  readonly images: ReadonlyMap<string, Blob>;
  /** The first bytes of each image, where its size is written. */
  readonly imageHeaders: ReadonlyMap<string, Uint8Array>;
  readonly problems: readonly Problem[];
}

/** The first bytes of an image, which hold its size. */
export async function readImageHeader(image: Blob): Promise<Uint8Array> {
  return new Uint8Array(await image.slice(0, IMAGE_HEADER_BYTES).arrayBuffer());
}

/** Reads the files that belong to the format, and reports those that are out of place. */
export async function readProject(
  storage: ProjectStorage,
  limits: ReadLimits = DEFAULT_READ_LIMITS,
): Promise<StoredFiles> {
  const stored = await storage.list();
  if (!stored.has(MANIFEST_PATH)) {
    throw new ProjectStorageError(
      `${storage.name} has no ${MANIFEST_PATH}, so it is not a Fennec project`,
    );
  }
  const files = new Map<string, string>();
  const images = new Map<string, Blob>();
  const imageHeaders = new Map<string, Uint8Array>();
  const problems = new ProblemList();
  const misnamed = new Set<string>();
  const strict = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const lenient = new TextDecoder("utf-8", { ignoreBOM: true });
  let total = 0;
  const count = (path: string, size: number) => {
    total += size;
    if (size > limits.maxFileSize || total > limits.maxTotalSize) {
      throw new ProjectStorageError(`Cannot read ${path}: the project's files are too large`);
    }
  };
  for (const [path, blob] of [...stored].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const [top = "", ...inside] = path.split("/");
    if (!TOP_LEVEL_NAMES.includes(top)) {
      if (isProjectName(top) && !misnamed.has(top)) {
        misnamed.add(top);
        const message = `Fennec ignores this; rename it to ${top.toLowerCase()} (names are case-sensitive)`;
        problems.add(createProblem("unknown-file", { file: top }, message));
      }
      continue;
    }
    if (inside.length > (PROJECT_FOLDERS.get(top) ?? 0)) {
      const message = "This is not part of the Fennec project format; Fennec ignores it";
      problems.add(createProblem("unknown-file", { file: path }, message));
      continue;
    }
    const { kind } = classifyPath(path);
    if (kind === "other") continue;
    if (kind === "unknown" || kind === "image") {
      files.set(path, "");
      if (kind === "image") {
        images.set(path, blob);
        const header = await readImageHeader(blob);
        imageHeaders.set(path, header);
        count(path, header.length);
      }
      continue;
    }
    count(path, blob.size);
    const bytes = await blob.arrayBuffer();
    try {
      files.set(path, strict.decode(bytes));
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      files.set(path, lenient.decode(bytes));
      const message = "This file is not valid UTF-8 text";
      problems.add(createProblem("unreadable-file", { file: path }, message));
    }
  }
  return { files, images, imageHeaders, problems: problems.toArray() };
}
