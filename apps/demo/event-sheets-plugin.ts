/**
 * A Vite plugin that compiles event sheets when they are imported (docs/adr/0053):
 * `import { createEventSystem } from "../project/scenes/desert/desert.events"`. It loads
 * the project around the sheet, so the sheet's object names resolve, and reports mistakes
 * at their line. The export milestone (M12) replaces it with the real build.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { compileEventSheet } from "@fennec-wge/compiler";
import {
  hasErrors,
  IMAGE_HEADER_BYTES,
  loadProject,
  MANIFEST_PATH,
  type PropertiesCheck,
  SHARED_FUNCTIONS_PATH,
} from "@fennec-wge/format";
import {
  CORE_BEHAVIOR_TYPES,
  CORE_EVENT_PROVIDERS,
  CORE_OBJECT_TYPES,
} from "@fennec-wge/plugins-core";
import { checkObjectProperties } from "@fennec-wge/runtime";
import { type Plugin, transformWithOxc } from "vite";

function projectPaths(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .sort();
}

/** Reads a project folder as `fennec` does: images are listed, and read by `readImageHeaders`. */
export function readProjectFiles(folder: string): Map<string, string> {
  return new Map(
    projectPaths(folder).map((path) => [
      path,
      path.endsWith(".png") ? "" : readFileSync(join(folder, path), "utf8"),
    ]),
  );
}

/** The first bytes of each image of a project folder, where its size is written. */
export function readImageHeaders(folder: string): Map<string, Uint8Array> {
  return new Map(
    projectPaths(folder)
      .filter((path) => path.endsWith(".png"))
      .map((path) => [path, readFileSync(join(folder, path)).subarray(0, IMAGE_HEADER_BYTES)]),
  );
}

/** Checks object and behavior properties with the built-in plugins. */
export const checkProperties: PropertiesCheck = (object, images) =>
  checkObjectProperties(CORE_OBJECT_TYPES, object, images, CORE_BEHAVIOR_TYPES);

/** The folder of the project a file belongs to: the nearest one with a fennec.json. */
function projectFolderOf(file: string): string {
  let folder = dirname(file);
  for (;;) {
    if (readdirSync(folder).includes(MANIFEST_PATH)) return folder;
    const parent = dirname(folder);
    if (parent === folder) throw new Error(`${file} is not inside a Fennec project`);
    folder = parent;
  }
}

/**
 * Compiles an event sheet of a project folder to TypeScript, with the built-in plugins.
 * Throws an error that lists every mistake, at its line and column.
 */
export function compileProjectSheet(folder: string, path: string): string {
  const files = readProjectFiles(folder);
  const loaded = loadProject(files, { checkProperties, imageHeaders: readImageHeaders(folder) });
  if (loaded.project === undefined || hasErrors(loaded.problems)) {
    throw new Error(`The project ${folder} has errors: run fennec check on it`);
  }
  const text = files.get(path);
  if (text === undefined) throw new Error(`The project ${folder} has no file ${path}`);
  // The sheet's scene is the one whose scene.json sits next to it; loadProject checked it.
  // Without one, the sheet reads no scene variables.
  const sceneFile = `${path.slice(0, path.lastIndexOf("/") + 1)}scene.json`;
  const sceneId = (JSON.parse(files.get(sceneFile) ?? "{}") as { id?: unknown }).id;
  const scene = loaded.project.scenes.find((candidate) => candidate.definition.id === sceneId);
  const functions = files.get(SHARED_FUNCTIONS_PATH);
  const result = compileEventSheet(text, {
    ...(functions === undefined
      ? {}
      : { functions: { path: SHARED_FUNCTIONS_PATH, text: functions } }),
    path,
    objects: loaded.project.objects,
    gameVariables: loaded.project.manifest.variables,
    sceneVariables: scene?.definition.variables ?? {},
    objectTypes: CORE_OBJECT_TYPES,
    behaviorTypes: CORE_BEHAVIOR_TYPES,
    providers: CORE_EVENT_PROVIDERS,
  });
  if (result.code === undefined) {
    const lines = result.issues.map(
      (issue) => `${issue.path ?? path}:${issue.line}:${issue.column} ${issue.message}`,
    );
    throw new Error(`The event sheet cannot be compiled:\n${lines.join("\n")}`);
  }
  return result.code;
}

/** The plugin: `.events` files import as compiled modules. */
export function eventSheets(): Plugin {
  return {
    name: "fennec-event-sheets",
    async load(id) {
      if (!id.endsWith(".events")) return null;
      const folder = projectFolderOf(id);
      // Names, types, variables and shared functions come from these files: a change there
      // recompiles.
      for (const path of readProjectFiles(folder).keys()) {
        if (path.endsWith(".json") || path === SHARED_FUNCTIONS_PATH) {
          this.addWatchFile(join(folder, path));
        }
      }
      const path = relative(folder, id).split(sep).join("/");
      const code = compileProjectSheet(folder, path);
      const javascript = await transformWithOxc(code, `${id}.ts`, { lang: "ts" });
      return { code: javascript.code, map: null };
    },
  };
}
