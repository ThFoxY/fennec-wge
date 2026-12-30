/**
 * Plans `fennec format`: load a project, then save it in canonical form (docs/adr/0040).
 * Pure: it returns the changes to make; the caller writes them.
 */
import { type LoadOptions, loadProject } from "./load-project.ts";
import type { Problem } from "./problems.ts";
import { classifyPath } from "./project-paths.ts";
import { type ProjectFiles, saveProject } from "./save-project.ts";

/** What `fennec format` must change on disk. */
export interface FormatResult {
  /** False when a problem that formatting cannot fix prevents it; nothing must be written. */
  readonly ok: boolean;
  /** Problems found while loading. When `ok`, formatting fixes every error among them. */
  readonly problems: readonly Problem[];
  /** Files to create or overwrite, sorted by path. Unchanged files are not listed. */
  readonly write: ReadonlyMap<string, string>;
  /** Project files to delete because their content moved to a new path, sorted. */
  readonly remove: readonly string[];
}

/**
 * Plans the canonical form of a project. Images and files outside the project format are
 * never written or removed; image settings files are written, never removed.
 */
export function formatProject(files: ProjectFiles, options: LoadOptions = {}): FormatResult {
  const { project, problems } = loadProject(files, options);
  const blocked = problems.some((problem) => problem.severity === "error" && !problem.fixable);
  if (project === undefined || blocked) {
    return { ok: false, problems, write: new Map(), remove: [] };
  }
  const saved = saveProject(project, files);
  const write = new Map(
    [...saved]
      .filter(([path, text]) => files.get(path) !== text)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
  const remove = [...files.keys()].filter((path) => !saved.has(path) && isFormatFile(path)).sort();
  return { ok: true, problems, write, remove };
}

/** Tells whether a file is written by the serializer, so formatting may move it. */
function isFormatFile(path: string): boolean {
  const { kind } = classifyPath(path);
  return (
    kind === "manifest" ||
    kind === "object" ||
    kind === "folder" ||
    kind === "scene" ||
    kind === "instances" ||
    kind === "events" ||
    kind === "functions"
  );
}
