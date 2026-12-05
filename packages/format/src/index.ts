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
export { type FormatResult, formatProject } from "./format-project.ts";
export { GENERATED_FILES } from "./generated-files.ts";
export { createId, ID_PATTERN, isId, type RandomBytes } from "./id.ts";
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
export { type LoadResult, loadProject } from "./load-project.ts";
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
export { toSlug } from "./names.ts";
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
export { classifyPath, objectPath, type ProjectFileKind, scenePaths } from "./project-paths.ts";
export {
  type Project,
  type ProjectFiles,
  type ProjectScene,
  SaveProjectError,
  saveProject,
} from "./save-project.ts";
export {
  CURRENT_FORMAT_VERSION,
  type Instance,
  InstanceSchema,
  type Layer,
  type ObjectDefinition,
  ObjectDefinitionSchema,
  type ProjectManifest,
  ProjectManifestSchema,
  type ProjectSettings,
  type SceneDefinition,
  SceneDefinitionSchema,
  TEXTURE_FILTERING_MODES,
  type TextureFiltering,
} from "./schemas.ts";
