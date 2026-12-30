/**
 * Loads a project from its files: parse, migrate, validate, check (docs/adr/0036 to 0040).
 */
import type { JsonValue } from "./canonical-json.ts";
import {
  checkConsistency,
  checkProperties,
  type Located,
  type LocatedProject,
  type LocatedScene,
  type PropertiesCheck,
} from "./check-project.ts";
import { GENERATED_FILES } from "./generated-files.ts";
import { readImageSize } from "./image-size.ts";
import {
  JsonParseError,
  parseJson,
  parseJsonLines,
  type SourcePosition,
  type SourcePositions,
} from "./json-parser.ts";
import {
  MANIFEST_PATH,
  type MigrateOptions,
  migrateDocuments,
  readFormatVersion,
  UnsupportedVersionError,
} from "./migrations.ts";
import { createProblem, type Problem, ProblemList } from "./problems.ts";
import {
  classifyPath,
  eventsPathIn,
  INSTANCES_FILE,
  imageSettingsPath,
  REPLAY_FILE_SUFFIX,
  REPLAYS_FOLDER,
  SCENE_FILE,
  SHARED_FUNCTIONS_PATH,
} from "./project-paths.ts";
import { type ReplayDefinition, ReplayDefinitionSchema } from "./replays.ts";
import {
  type Project,
  type ProjectFiles,
  type ProjectImage,
  type ProjectScene,
  saveProject,
  sortById,
} from "./save-project.ts";
import {
  CURRENT_FORMAT_VERSION,
  DEFAULT_IMAGE_SETTINGS,
  type FolderDefinition,
  FolderDefinitionSchema,
  ImageSettingsSchema,
  type Instance,
  InstanceSchema,
  ObjectDefinitionSchema,
  ProjectManifestSchema,
  SceneDefinitionSchema,
} from "./schemas.ts";
import { validateValue } from "./validate.ts";

/** What checking an event sheet gives. */
export interface EventsCheckResult {
  /** Problems in the sheet, with its file, line and column. */
  readonly problems: readonly Problem[];
  /** Its canonical text, when it can be formatted: what `fennec format` writes. */
  readonly formatted?: string;
}

/**
 * Checks one event sheet: its file, its text, the project it belongs to, and its scene, or
 * no scene for `functions.events`. Given by the caller, which knows the compiler and the
 * plugins: the format does not.
 */
export type EventsCheck = (
  file: string,
  text: string,
  project: Project,
  scene: ProjectScene | undefined,
) => EventsCheckResult;

/** Options of `loadProject`. */
export interface LoadOptions extends MigrateOptions {
  /**
   * Checks the properties of each object with the plugin of its type. Without it, the
   * properties only have to be plain JSON.
   */
  readonly checkProperties?: PropertiesCheck;
  /**
   * Checks each event sheet. The project returned holds their canonical text, so a sheet
   * that differs from it is reported as not canonical, and `fennec format` rewrites it.
   * Without it, event sheets are kept as they are.
   */
  readonly checkEvents?: EventsCheck;
  /**
   * The first bytes of image files, by path: at least `IMAGE_HEADER_BYTES`, or the whole
   * file when it is shorter. Each image they give gets its width and height, which
   * collisions need (docs/adr/0061); an image whose size cannot be read is a problem.
   */
  readonly imageHeaders?: ReadonlyMap<string, Uint8Array>;
}

/** Result of loading a project. */
export interface LoadResult {
  /**
   * The project, or undefined when a file cannot be parsed or does not match the format.
   * A project with consistency problems (such as a broken reference) is still returned.
   */
  readonly project: Project | undefined;
  /** Every problem found, sorted by file and line. */
  readonly problems: readonly Problem[];
}

type Positions = SourcePositions;

/** Used when no position is known, such as after a migration. */
const NO_POSITIONS: SourcePositions = { get: () => undefined };

/** What parsing gave: the documents, and where values start in each file. */
interface ParsedFiles {
  readonly documents: Map<string, JsonValue>;
  /** For a JSON file, its positions; for a JSON Lines file, one per record. */
  readonly positions: Map<string, Positions | readonly Positions[]>;
  /** Files that exist but could not be parsed: already reported, never "missing". */
  readonly unreadable: Set<string>;
  /** Paths of the image files, whose content is never read. */
  readonly images: Set<string>;
  readonly problems: ProblemList;
}

/**
 * Loads a project from its files. Never throws for a problem in the project: problems are
 * returned, with their file and line. In `assets/`, only images and their settings files
 * are used; other files are ignored. `options` can check object properties, and replaces
 * the migrations in tests.
 */
export function loadProject(files: ProjectFiles, options: LoadOptions = {}): LoadResult {
  const currentVersion = options.targetVersion ?? CURRENT_FORMAT_VERSION;
  const parsed = parseFiles(files);
  const problems = parsed.problems;
  const done = (project?: Project): LoadResult => ({ project, problems: problems.toArray() });

  if (!files.has(MANIFEST_PATH)) {
    problems.add(
      createProblem(
        "missing-file",
        { file: MANIFEST_PATH },
        "This folder has no fennec.json, so it is not a Fennec project",
      ),
    );
    return done();
  }
  if (!parsed.documents.has(MANIFEST_PATH)) return done();

  let version: number;
  try {
    version = readFormatVersion(parsed.documents.get(MANIFEST_PATH), currentVersion);
  } catch (error) {
    if (!(error instanceof UnsupportedVersionError)) throw error;
    const position = positionOf(parsed.positions.get(MANIFEST_PATH), "/formatVersion");
    problems.add(
      createProblem(
        "unsupported-version",
        { file: MANIFEST_PATH, line: position?.line, column: position?.column },
        error.message,
      ),
    );
    return done();
  }
  // A project with unreadable files cannot be migrated: report what is known and stop.
  if (version < currentVersion && problems.hasErrors()) return done();

  const migrated = version < currentVersion;
  let documents: ReadonlyMap<string, JsonValue> = parsed.documents;
  if (migrated) {
    try {
      documents = migrateDocuments(parsed.documents, options).documents;
    } catch (error) {
      // A migration that fails on unexpected old data must not crash `fennec check`.
      const reason = error instanceof Error ? error.message : String(error);
      problems.add(
        createProblem(
          "unsupported-version",
          { file: MANIFEST_PATH },
          `Fennec could not upgrade this project from format version ${version}: ${reason}`,
        ),
      );
      return done();
    }
  }
  if (migrated) {
    problems.add(
      createProblem(
        "outdated-version",
        { file: MANIFEST_PATH },
        `This project uses format version ${version}; the current version is ${currentVersion}. Run fennec format to upgrade it`,
      ),
    );
  }
  // After a migration, positions in the original files no longer match the documents.
  const positions = migrated
    ? new Map<string, Positions | readonly Positions[]>()
    : parsed.positions;

  const located = validateDocuments(documents, positions, parsed, problems);
  if (located === undefined || problems.hasBlockingErrors()) return done();

  let project = toProject(located, documents);
  if (options.imageHeaders !== undefined) {
    project = measureImages(project, options.imageHeaders, problems);
  }
  checkConsistency(located, problems);
  if (options.checkProperties !== undefined) {
    checkProperties(located, options.checkProperties, problems);
  }
  if (options.checkEvents !== undefined) {
    project = checkEventSheets(project, located, documents, options.checkEvents, problems);
  }
  if (!migrated && !problems.hasBlockingErrors()) {
    problems.addAll(checkCanonicalForm(project, files));
  }
  return done(project);
}

/** Gives each image whose header is known its size. */
function measureImages(
  project: Project,
  headers: ReadonlyMap<string, Uint8Array>,
  problems: ProblemList,
): Project {
  const images = project.images.map((image) => {
    const header = headers.get(image.path);
    if (header === undefined) return image;
    const size = readImageSize(header);
    if (size !== undefined) return { ...image, ...size };
    problems.add(
      createProblem(
        "unreadable-file",
        { file: image.path },
        "Fennec cannot read this image's size in its first 64 KiB: it must be a PNG, JPEG or WebP file that gives its size there",
      ),
    );
    return image;
  });
  return { ...project, images };
}

/** A `.replay.json` file directly in `replays/` whose name the format does not accept. */
function isMisnamedReplay(path: string): boolean {
  const [folder, file, ...rest] = path.split("/");
  return (
    folder === REPLAYS_FOLDER && rest.length === 0 && (file ?? "").endsWith(REPLAY_FILE_SUFFIX)
  );
}

function parseFiles(files: ProjectFiles): ParsedFiles {
  const result: ParsedFiles = {
    documents: new Map(),
    positions: new Map(),
    unreadable: new Set(),
    images: new Set(),
    problems: new ProblemList(),
  };
  for (const [path, text] of files) {
    const { kind } = classifyPath(path);
    if (kind === "other" || kind === "generated") continue;
    if (kind === "unknown" && isMisnamedReplay(path)) {
      // An error, not a warning: fennec test would skip this replay without a word.
      result.problems.add(
        createProblem(
          "invalid-value",
          { file: path },
          "A replay's name is lower-case letters and digits joined by hyphens, such as jump-wall.replay.json: rename this file so fennec test runs it",
        ),
      );
      continue;
    }
    if (kind === "unknown") {
      result.problems.add(
        createProblem(
          "unknown-file",
          { file: path },
          "This file is not part of the Fennec project format; Fennec ignores it",
        ),
      );
      continue;
    }
    if (kind === "events" || kind === "functions") {
      result.documents.set(path, text);
      continue;
    }
    if (kind === "image") {
      result.images.add(path);
      continue;
    }
    try {
      if (kind === "instances") {
        const records = parseJsonLines(text);
        result.documents.set(
          path,
          records.map((record) => record.value),
        );
        result.positions.set(
          path,
          records.map((record) => record.positions),
        );
      } else {
        const { value, positions } = parseJson(text);
        result.documents.set(path, value);
        result.positions.set(path, positions);
      }
    } catch (error) {
      if (!(error instanceof JsonParseError)) throw error;
      result.unreadable.add(path);
      result.problems.add(
        createProblem(
          error.code,
          { file: path, line: error.line, column: error.column },
          error.message,
        ),
      );
    }
  }
  return result;
}

function positionOf(
  positions: Positions | readonly Positions[] | undefined,
  pointer: string,
): SourcePosition | undefined {
  return positions === undefined || isRecordPositions(positions)
    ? undefined
    : positions.get(pointer);
}

function jsonPositions(positions: Positions | readonly Positions[] | undefined): Positions {
  return positions === undefined || isRecordPositions(positions) ? NO_POSITIONS : positions;
}

function isRecordPositions(
  positions: Positions | readonly Positions[],
): positions is readonly Positions[] {
  return Array.isArray(positions);
}

/** Validates every document against its schema. Returns undefined if the manifest is invalid. */
function validateDocuments(
  documents: ReadonlyMap<string, JsonValue>,
  positions: ReadonlyMap<string, Positions | readonly Positions[]>,
  parsed: ParsedFiles,
  problems: ProblemList,
): LocatedProject | undefined {
  const { unreadable } = parsed;
  const validate = <T>(
    schema: Parameters<typeof validateValue<T>>[0],
    path: string,
  ): Located<T> | undefined => {
    const filePositions = jsonPositions(positions.get(path));
    const result = validateValue(schema, documents.get(path), path, filePositions);
    if (result.success) return { value: result.output, file: path, positions: filePositions };
    problems.addAll(result.problems);
    return undefined;
  };

  const manifest = validate(ProjectManifestSchema, MANIFEST_PATH);
  const objects = [];
  const objectFolders: Located<FolderDefinition>[] = [];
  const replays: (Located<ReplayDefinition> & { readonly name: string })[] = [];
  const folders = new Set<string>();
  const eventSheets = new Map<string, string>();
  for (const path of [...documents.keys()].sort()) {
    const kind = classifyPath(path);
    if (kind.kind === "object") {
      const object = validate(ObjectDefinitionSchema, path);
      if (object !== undefined) objects.push(object);
    } else if (kind.kind === "folder") {
      const folder = validate(FolderDefinitionSchema, path);
      if (folder !== undefined) objectFolders.push(folder);
    } else if (kind.kind === "replay") {
      const replay = validate(ReplayDefinitionSchema, path);
      if (replay !== undefined) replays.push({ ...replay, name: kind.name });
    } else if (kind.kind === "scene" || kind.kind === "instances" || kind.kind === "events") {
      folders.add(kind.folder);
    }
    if (kind.kind === "events") {
      // Event sheets match without case, so a case-sensitive disk can hold two of them.
      const first = eventSheets.get(kind.folder);
      if (first === undefined) {
        eventSheets.set(kind.folder, path);
      } else {
        problems.add(
          createProblem(
            "duplicate-name",
            { file: path },
            `The scene folder ${kind.folder}/ has two event sheets, ${first.slice(kind.folder.length + 1)} and ${path.slice(kind.folder.length + 1)}. Keep only one`,
          ),
        );
      }
    }
  }

  const scenes: LocatedScene[] = [];
  for (const folder of [...folders].sort()) {
    const scenePath = `${folder}/${SCENE_FILE}`;
    if (!documents.has(scenePath)) {
      if (unreadable.has(scenePath)) continue;
      problems.add(
        createProblem(
          "missing-file",
          { file: scenePath },
          `The scene folder ${folder}/ has no ${SCENE_FILE}`,
        ),
      );
      continue;
    }
    const definition = validate(SceneDefinitionSchema, scenePath);
    const instancesPath = `${folder}/${INSTANCES_FILE}`;
    const instances = unreadable.has(instancesPath)
      ? []
      : validateInstances(documents, positions, instancesPath, problems);
    if (definition !== undefined) scenes.push({ definition, folder, instances });
  }
  const unsettledImages = new Set<string>();
  const images = validateImages(documents, parsed, validate, problems, unsettledImages);
  return manifest === undefined
    ? undefined
    : { manifest, objects, folders: objectFolders, scenes, images, replays, unsettledImages };
}

/**
 * Reads the settings of every image. An image with no settings file gets the default
 * settings, and is added to `unsettled`; `fennec format` writes them. A settings file
 * with no image is an error.
 */
function validateImages(
  documents: ReadonlyMap<string, JsonValue>,
  parsed: ParsedFiles,
  validate: <T>(
    schema: Parameters<typeof validateValue<T>>[0],
    path: string,
  ) => Located<T> | undefined,
  problems: ProblemList,
  unsettled: Set<string>,
): ProjectImage[] {
  const images: ProjectImage[] = [];
  for (const path of [...parsed.images].sort()) {
    const settingsPath = imageSettingsPath(path);
    if (parsed.unreadable.has(settingsPath)) continue;
    if (!documents.has(settingsPath)) {
      problems.add(
        createProblem(
          "not-canonical",
          { file: path },
          `This image has no settings file, ${settingsPath}. Run fennec format to create it: a plain image with the project's filtering`,
        ),
      );
      images.push({ path, settings: DEFAULT_IMAGE_SETTINGS });
      unsettled.add(path);
      continue;
    }
    const settings = validate(ImageSettingsSchema, settingsPath);
    if (settings !== undefined) images.push({ path, settings: settings.value });
  }
  for (const path of [...documents.keys()].sort()) {
    const kind = classifyPath(path);
    if (kind.kind === "image-settings" && !parsed.images.has(kind.image)) {
      problems.add(
        createProblem(
          "missing-file",
          { file: path },
          `There is no image ${kind.image} for these settings. Restore the image, or delete this file`,
        ),
      );
    }
  }
  return images;
}

function validateInstances(
  documents: ReadonlyMap<string, JsonValue>,
  positions: ReadonlyMap<string, Positions | readonly Positions[]>,
  path: string,
  problems: ProblemList,
): Located<Instance>[] {
  const records = documents.get(path);
  if (records === undefined) {
    problems.add(
      createProblem(
        "not-canonical",
        { file: path },
        `The scene has no ${INSTANCES_FILE}. Run fennec format to create it`,
      ),
    );
    return [];
  }
  const recordPositions = positions.get(path);
  const instances: Located<Instance>[] = [];
  (records as readonly JsonValue[]).forEach((record, index) => {
    const filePositions = Array.isArray(recordPositions)
      ? (recordPositions[index] ?? NO_POSITIONS)
      : NO_POSITIONS;
    const result = validateValue(InstanceSchema, record, path, filePositions);
    if (result.success)
      instances.push({ value: result.output, file: path, positions: filePositions });
    else problems.addAll(result.problems);
  });
  return instances;
}

function toProject(located: LocatedProject, documents: ReadonlyMap<string, JsonValue>): Project {
  // Two scenes have the same place after some Git merges: the ID decides, for everyone alike.
  const scenes = [...located.scenes].sort(
    ({ definition: { value: a } }, { definition: { value: b } }) =>
      a.order - b.order || (a.id < b.id ? -1 : 1),
  );
  const functions = documents.get(SHARED_FUNCTIONS_PATH);
  return {
    manifest: located.manifest.value,
    objects: sortById(located.objects.map((object) => object.value)),
    scenes: scenes.map((scene) => {
      const events = findEvents(documents, scene.folder);
      return {
        definition: scene.definition.value,
        instances: sortById(scene.instances.map((instance) => instance.value)),
        ...(typeof events === "string" ? { events } : {}),
      };
    }),
    ...(typeof functions === "string" ? { functions } : {}),
    images: located.images,
    folders: located.folders
      .map(({ value }) => value)
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
    replays: located.replays.map((replay) => ({ name: replay.name, ...replay.value })),
  };
}

/**
 * Runs the event sheet check on the shared functions and on each scene, and keeps the
 * canonical text it gives.
 */
function checkEventSheets(
  project: Project,
  located: LocatedProject,
  documents: ReadonlyMap<string, JsonValue>,
  check: EventsCheck,
  problems: ProblemList,
): Project {
  const folders = new Map(located.scenes.map((scene) => [scene.definition.value.id, scene.folder]));
  const scenes = project.scenes.map((scene) => {
    const folder = folders.get(scene.definition.id);
    if (scene.events === undefined || folder === undefined) return scene;
    const file =
      [...documents.keys()].find((path) => {
        const kind = classifyPath(path);
        return kind.kind === "events" && kind.folder === folder;
      }) ?? eventsPathIn(folder);
    const result = check(file, scene.events, project, scene);
    problems.addAll(result.problems);
    return result.formatted === undefined ? scene : { ...scene, events: result.formatted };
  });
  if (project.functions === undefined) return { ...project, scenes };
  const result = check(SHARED_FUNCTIONS_PATH, project.functions, project, undefined);
  problems.addAll(result.problems);
  return { ...project, scenes, functions: result.formatted ?? project.functions };
}

/** The event sheet of a scene folder, matched without case like `classifyPath` does. */
function findEvents(
  documents: ReadonlyMap<string, JsonValue>,
  folder: string,
): JsonValue | undefined {
  for (const [path, value] of documents) {
    const kind = classifyPath(path);
    if (kind.kind === "events" && kind.folder === folder) return value;
  }
  return undefined;
}

/** Compares each file with its canonical form. */
function checkCanonicalForm(project: Project, files: ProjectFiles): Problem[] {
  const problems: Problem[] = [];
  for (const [path, expected] of saveProject(project, files)) {
    const actual = files.get(path);
    if ((GENERATED_FILES as readonly string[]).includes(path)) {
      if (actual !== expected) {
        problems.push(
          createProblem(
            "generated-file",
            { file: path },
            `The Fennec block in ${path} is ${actual === undefined ? "missing" : "out of date"}. Run fennec format to update it`,
          ),
        );
      }
      continue;
    }
    // A file whose canonical path does not exist yet was renamed or is missing: reported elsewhere.
    if (actual === undefined || actual === expected) continue;
    const line = firstDifferentLine(actual, expected);
    const hint = actual.includes("\r") ? " (it uses CRLF line endings)" : "";
    problems.push(
      createProblem(
        "not-canonical",
        { file: path, line },
        `This file is not in canonical form${hint}; first difference at line ${line}. Run fennec format to fix it`,
      ),
    );
  }
  return problems;
}

/** Line number, from 1, of the first line that differs. */
export function firstDifferentLine(actual: string, expected: string): number {
  const actualLines = actual.split("\n");
  const expectedLines = expected.split("\n");
  const length = Math.max(actualLines.length, expectedLines.length);
  for (let index = 0; index < length; index++) {
    if (actualLines[index] !== expectedLines[index]) return index + 1;
  }
  return length;
}
