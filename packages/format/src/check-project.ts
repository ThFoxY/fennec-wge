/**
 * Consistency checks across the files of a project: unique IDs and names, references that
 * point somewhere, files named after their entity.
 */
import type { SourcePositions } from "./json-parser.ts";
import { toSlug } from "./names.ts";
import { createProblem, type Problem, type ProblemCode, type ProblemList } from "./problems.ts";
import { folderFilePath, objectPath, scenePaths } from "./project-paths.ts";
import type { ReplayDefinition } from "./replays.ts";
import type { ProjectImage } from "./save-project.ts";
import type {
  FolderDefinition,
  ImageSettings,
  Instance,
  ObjectDefinition,
  ProjectManifest,
  SceneDefinition,
} from "./schemas.ts";
import { describePath, findPosition } from "./validate.ts";

/** A validated value, with the file it comes from and where its values start. */
export interface Located<T> {
  readonly value: T;
  readonly file: string;
  readonly positions: SourcePositions;
}

/** A validated scene: its settings, folder and instances. */
export interface LocatedScene {
  readonly definition: Located<SceneDefinition>;
  /** Folder the scene was read from, such as `scenes/level-1`. */
  readonly folder: string;
  readonly instances: readonly Located<Instance>[];
}

/** Every validated part of a project, as read from its files. */
export interface LocatedProject {
  readonly manifest: Located<ProjectManifest>;
  readonly objects: readonly Located<ObjectDefinition>[];
  readonly folders: readonly Located<FolderDefinition>[];
  readonly scenes: readonly LocatedScene[];
  readonly images: readonly ProjectImage[];
  /** Validated replays, with the name their file gives. */
  readonly replays: readonly (Located<ReplayDefinition> & { readonly name: string })[];
  /** Images with no settings file yet: they have the default settings until formatted. */
  readonly unsettledImages: ReadonlySet<string>;
}

/** A problem in the properties of an object, found by the plugin of its type. */
export interface PropertyIssue {
  /** Keys from `properties` down to the value, such as `["animations", "run", "fps"]`. */
  readonly path: readonly (string | number)[];
  /** Index of the behavior whose properties are wrong; none for the object's own. */
  readonly behavior?: number;
  readonly message: string;
  /** `broken-reference` for a reference to something missing, such as an image. */
  readonly code: "invalid-value" | "broken-reference";
}

/**
 * Checks the properties of one object, with the settings of every image by path. Given by
 * the caller, which knows the plugins: the format does not.
 */
export type PropertiesCheck = (
  object: ObjectDefinition,
  images: ReadonlyMap<string, ImageSettings>,
) => readonly PropertyIssue[];

/** Runs every consistency check, adding problems in a stable order. */
export function checkConsistency(project: LocatedProject, problems: ProblemList): void {
  checkIds(project, problems);
  checkNames(project, problems);
  checkReferences(project, problems);
  checkFileNames(project, problems);
}

function problemAt(
  code: ProblemCode,
  located: Located<unknown>,
  pointer: string,
  message: string,
): Problem {
  const position = located.positions.get(pointer) ?? located.positions.get("");
  return createProblem(
    code,
    { file: located.file, line: position?.line, column: position?.column },
    message,
  );
}

function describeLocation(located: Located<unknown>, pointer: string): string {
  const line = (located.positions.get(pointer) ?? located.positions.get(""))?.line;
  return line === undefined ? located.file : `${located.file}:${line}`;
}

function checkIds(project: LocatedProject, problems: ProblemList): void {
  // Where each ID is first used; described only for a duplicate, so a valid project with
  // many IDs costs no position lookups.
  const seen = new Map<string, { located: Located<unknown>; pointer: string; kind: string }>();
  const visit = (id: string, located: Located<unknown>, pointer: string, kind: string): void => {
    const firstUse = seen.get(id);
    if (firstUse === undefined) {
      seen.set(id, { located, pointer, kind });
      return;
    }
    const first = `${firstUse.kind} at ${describeLocation(firstUse.located, firstUse.pointer)}`;
    problems.add(
      problemAt(
        "duplicate-id",
        located,
        pointer,
        `The ID "${id}" is already used by the ${first}. Give this ${kind} a new ID`,
      ),
    );
  };
  for (const object of project.objects) visit(object.value.id, object, "/id", "object");
  for (const scene of project.scenes) {
    visit(scene.definition.value.id, scene.definition, "/id", "scene");
    scene.definition.value.layers.forEach((layer, index) => {
      visit(layer.id, scene.definition, `/layers/${index}/id`, "layer");
    });
    for (const instance of scene.instances) visit(instance.value.id, instance, "/id", "instance");
  }
}

function checkNames(project: LocatedProject, problems: ProblemList): void {
  const checkSlugs = (entities: readonly Located<{ name: string }>[], kind: string): void => {
    const seen = new Map<string, string>();
    for (const entity of entities) {
      const slug = toSlug(entity.value.name);
      const first = seen.get(slug);
      if (first === undefined) {
        seen.set(slug, entity.value.name);
        continue;
      }
      problems.add(
        problemAt(
          "duplicate-name",
          entity,
          "/name",
          `The ${kind}s "${first}" and "${entity.value.name}" would both be saved as "${slug}". Rename one of them`,
        ),
      );
    }
  };
  checkSlugs(project.objects, "object");
  checkSlugs(
    project.scenes.map((scene) => scene.definition),
    "scene",
  );
  const files = new Map<string, string>();
  for (const folder of project.folders) {
    const { path } = folder.value;
    const file = folderFilePath(path);
    const first = files.get(file);
    if (first === undefined) {
      files.set(file, path);
      continue;
    }
    problems.add(
      problemAt(
        "duplicate-name",
        folder,
        "/path",
        `The folders "${first}" and "${path}" would both be saved as ${file}. Rename or delete one of them`,
      ),
    );
  }
  for (const scene of project.scenes) {
    const names = new Set<string>();
    scene.definition.value.layers.forEach((layer, index) => {
      if (names.has(layer.name)) {
        problems.add(
          problemAt(
            "duplicate-name",
            scene.definition,
            `/layers/${index}/name`,
            `This scene already has a layer named "${layer.name}". Rename one of them`,
          ),
        );
      }
      names.add(layer.name);
    });
  }
}

function checkReferences(project: LocatedProject, problems: ProblemList): void {
  const sceneIds = new Set(project.scenes.map((scene) => scene.definition.value.id));
  if (project.scenes.length === 0) {
    problems.add(
      createProblem(
        "no-scene",
        { file: project.manifest.file },
        "The project has no scene, so the game cannot be played",
      ),
    );
  }
  const { picture } = project.manifest.value;
  if (picture !== undefined && !project.images.some(({ path }) => path === picture)) {
    problems.add(
      problemAt(
        "broken-reference",
        project.manifest,
        "/picture",
        `The picture of the project, "${picture}", is not an image of assets/`,
      ),
    );
  }
  for (const replay of project.replays) {
    if (!sceneIds.has(replay.value.sceneId)) {
      problems.add(
        problemAt(
          "broken-reference",
          replay,
          "/sceneId",
          `The scene "${replay.value.sceneId}" this replay starts in does not exist`,
        ),
      );
    }
  }
  const objects = new Map(project.objects.map((object) => [object.value.id, object.value]));
  for (const scene of project.scenes) {
    const layerIds = new Set(scene.definition.value.layers.map((layer) => layer.id));
    for (const instance of scene.instances) {
      const object = objects.get(instance.value.objectId);
      if (object === undefined) {
        problems.add(
          problemAt(
            "broken-reference",
            instance,
            "/objectId",
            `The instance "${instance.value.id}" uses the object "${instance.value.objectId}", which does not exist`,
          ),
        );
      } else {
        checkInstanceVariables(instance, object, problems);
      }
      if (!layerIds.has(instance.value.layerId)) {
        problems.add(
          problemAt(
            "broken-reference",
            instance,
            "/layerId",
            `The instance "${instance.value.id}" is on the layer "${instance.value.layerId}", which this scene does not have`,
          ),
        );
      }
    }
  }
}

/** Checks that the variables an instance sets are its object's, with values of their type. */
function checkInstanceVariables(
  instance: Located<Instance>,
  object: ObjectDefinition,
  problems: ProblemList,
): void {
  for (const [name, value] of Object.entries(instance.value.variables ?? {})) {
    const initial = Object.hasOwn(object.variables, name) ? object.variables[name] : undefined;
    if (typeof initial === typeof value) continue;
    const [code, message] =
      initial === undefined
        ? (["broken-reference", `which the object "${object.name}" does not have`] as const)
        : (["invalid-value", `which is a ${typeof initial}, to a ${typeof value}`] as const);
    problems.add(
      problemAt(
        code,
        instance,
        `/variables/${name}`,
        `The instance "${instance.value.id}" sets the variable "${name}", ${message}`,
      ),
    );
  }
}

/** Asks the plugins of each object to check its properties and its behaviors'. */
export function checkProperties(
  project: LocatedProject,
  check: PropertiesCheck,
  problems: ProblemList,
): void {
  const images = new Map(project.images.map((image) => [image.path, image.settings]));
  const unsettled = [...project.unsettledImages].map((path) => JSON.stringify(path));
  for (const object of project.objects) {
    // Until `fennec format` writes an image's settings, its grid is unknown: checking a
    // cell against the default plain image would report a wrong problem, and block the
    // formatting that fixes it. The missing settings file is reported already.
    const properties = JSON.stringify(object.value.properties);
    if (unsettled.some((path) => properties.includes(path))) continue;
    for (const issue of check(object.value, images)) {
      const keys = [
        ...(issue.behavior === undefined ? [] : ["behaviors", issue.behavior]),
        "properties",
        ...issue.path,
      ];
      const position = findPosition(object.positions, keys);
      problems.add(
        createProblem(
          issue.code,
          { file: object.file, line: position?.line, column: position?.column },
          `${describePath(keys)}: ${issue.message}`,
        ),
      );
    }
  }
}

function checkFileNames(project: LocatedProject, problems: ProblemList): void {
  for (const object of project.objects) {
    const expected = objectPath(object.value.name);
    if (object.file !== expected) {
      problems.add(
        problemAt(
          "file-name-mismatch",
          object,
          "/name",
          `The object "${object.value.name}" should be saved as ${expected}. Run fennec format to rename the file`,
        ),
      );
    }
  }
  for (const folder of project.folders) {
    const expected = folderFilePath(folder.value.path);
    if (folder.file !== expected) {
      problems.add(
        problemAt(
          "file-name-mismatch",
          folder,
          "/path",
          `The folder "${folder.value.path}" should be saved as ${expected}. Run fennec format to rename the file`,
        ),
      );
    }
  }
  for (const scene of project.scenes) {
    const expected = scenePaths(scene.definition.value.name).folder;
    if (scene.folder !== expected) {
      problems.add(
        problemAt(
          "file-name-mismatch",
          scene.definition,
          "/name",
          `The scene "${scene.definition.value.name}" should be saved in ${expected}/. Run fennec format to rename the folder`,
        ),
      );
    }
  }
}
