/**
 * @fennec-wge/format: the Fennec game project format. Schemas, a strict parser, the
 * canonical serializer, migrations, and loading, checking, saving and formatting a project.
 * It reads and writes files as a map of paths to text, so it runs in Node.js and in the
 * browser. See docs/adr/0036 to 0040.
 */
export {
  CanonicalJsonError,
  type JsonValue,
  toCanonicalJson,
  toCanonicalJsonLine,
  toCanonicalJsonLines,
} from "./canonical-json.ts";
export type { PropertiesCheck, PropertyIssue } from "./check-project.ts";
export { type FormatResult, formatProject } from "./format-project.ts";
export { GENERATED_FILES } from "./generated-files.ts";
export { createId, ID_PATTERN, isId, type RandomBytes } from "./id.ts";
export { IMAGE_HEADER_BYTES, type ImageSize, readImageSize } from "./image-size.ts";
export {
  JsonParseError,
  type JsonParseErrorCode,
  MAX_JSON_DEPTH,
  MAX_JSON_LENGTH,
  MAX_JSON_LINES,
  type ParsedJson,
  type ParsedJsonLine,
  parseJson,
  parseJsonLines,
  type SourcePosition,
  type SourcePositions,
} from "./json-parser.ts";
export {
  type EventsCheck,
  type EventsCheckResult,
  type LoadOptions,
  type LoadResult,
  loadProject,
} from "./load-project.ts";
export {
  MANIFEST_PATH,
  MIGRATIONS,
  type MigrateOptions,
  type Migration,
  type MigrationResult,
  migrateDocuments,
  type ProjectDocuments,
  UnsupportedVersionError,
} from "./migrations.ts";
export { folderPathError, MAX_FOLDER_LEVELS, slugError, toSlug } from "./names.ts";
export {
  createProblem,
  formatProblem,
  hasErrors,
  MAX_PROBLEMS,
  MAX_PROBLEMS_PER_FILE,
  PROBLEM_CODES,
  type Problem,
  type ProblemCode,
  ProblemList,
  type ProblemLocation,
  type ProblemSeverity,
  sortProblems,
  toPrintable,
} from "./problems.ts";
export {
  ASSETS_FOLDER,
  classifyPath,
  FOLDERS_FOLDER,
  folderFilePath,
  IMAGE_EXTENSIONS,
  imageSettingsPath,
  objectPath,
  type ProjectFileKind,
  REPLAY_FILE_SUFFIX,
  REPLAYS_FOLDER,
  replayPath,
  SHARED_FUNCTIONS_PATH,
  scenePaths,
} from "./project-paths.ts";
export {
  checkpointCount,
  MAX_REPLAY_EVENTS,
  MAX_REPLAY_TICKS,
  REPLAY_CHECKPOINT_TICKS,
  REPLAY_NAME_PATTERN,
  type ReplayDefinition,
  ReplayDefinitionSchema,
  type ReplayEvent,
  type ReplayInput,
} from "./replays.ts";
export {
  type Project,
  type ProjectFiles,
  type ProjectImage,
  type ProjectReplay,
  type ProjectScene,
  SaveProjectError,
  saveProject,
} from "./save-project.ts";
export {
  type BehaviorDefinition,
  CURRENT_FORMAT_VERSION,
  DEFAULT_IMAGE_SETTINGS,
  type FolderDefinition,
  FolderDefinitionSchema,
  IMAGE_FILTERING_MODES,
  type ImageFiltering,
  type ImageGrid,
  type ImageSettings,
  ImageSettingsSchema,
  type Instance,
  InstanceSchema,
  type Layer,
  MAX_BEHAVIORS,
  MAX_LINE_LENGTH,
  MAX_SIZE,
  MAX_VARIABLES,
  type ObjectDefinition,
  ObjectDefinitionSchema,
  type ProjectManifest,
  ProjectManifestSchema,
  type ProjectSettings,
  SCENE_STYLES,
  type SceneDefinition,
  SceneDefinitionSchema,
  type SceneStyle,
  TEXTURE_FILTERING_MODES,
  type TextureFiltering,
  VARIABLE_NAME_PATTERN,
  type Variables,
  type VariableValue,
} from "./schemas.ts";
