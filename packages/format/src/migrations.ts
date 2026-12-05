/**
 * Format versions and migrations (docs/adr/0039). A migration upgrades the parsed files of a
 * project by one version. It works on plain JSON values, before schema validation, because
 * an old project does not match the current schemas.
 */
import type { JsonValue } from "./canonical-json.ts";
import { CURRENT_FORMAT_VERSION } from "./schemas.ts";

/** Path of the project manifest, which holds the format version. */
export const MANIFEST_PATH = "fennec.json";

/**
 * The parsed files of a project, by path. A JSON file is its value, a JSON Lines file is
 * the array of its records, and any other text file is its text.
 */
export type ProjectDocuments = ReadonlyMap<string, JsonValue>;

/** Upgrades a project from format version `from` to `from + 1`. */
export interface Migration {
  readonly from: number;
  /** What changes, for the changelog and the docs. */
  readonly description: string;
  /**
   * Returns the upgraded documents. It receives a copy it may change. It does not need to
   * set `formatVersion`: the caller does.
   */
  readonly migrate: (documents: Map<string, JsonValue>) => Map<string, JsonValue>;
}

/**
 * Every migration, in order. Empty while format version 1 is a draft: before v0.1.0 the
 * format changes without migrations (docs/adr/0039).
 */
export const MIGRATIONS: readonly Migration[] = [];

/** Why a project's format version cannot be used. */
export class UnsupportedVersionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsupportedVersionError";
  }
}

/** Options for tests: a different list of migrations and target version. */
export interface MigrateOptions {
  readonly migrations?: readonly Migration[];
  readonly targetVersion?: number;
}

/** Result of a migration. */
export interface MigrationResult {
  readonly documents: ProjectDocuments;
  /** Format version the project had before migrating. */
  readonly fromVersion: number;
  /** Descriptions of the migrations applied, in order. */
  readonly applied: readonly string[];
}

/**
 * Reads the format version of a parsed manifest. Throws `UnsupportedVersionError` if it is
 * missing, not a positive whole number, or newer than `newestVersion`.
 */
export function readFormatVersion(
  manifest: JsonValue | undefined,
  newestVersion: number = CURRENT_FORMAT_VERSION,
): number {
  const version =
    typeof manifest === "object" && manifest !== null && !Array.isArray(manifest)
      ? (manifest as Readonly<Record<string, JsonValue>>)["formatVersion"]
      : undefined;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    throw new UnsupportedVersionError(
      `${MANIFEST_PATH} must have a "formatVersion" that is a whole number from 1, found ${JSON.stringify(version) ?? "nothing"}`,
    );
  }
  if (version > newestVersion) {
    throw new UnsupportedVersionError(
      `This project uses format version ${version}, but this Fennec reads versions up to ${newestVersion}. Update Fennec to open it`,
    );
  }
  return version;
}

/**
 * Upgrades a project to the target version (by default, the current one). The input is
 * never changed. Throws `UnsupportedVersionError` for a missing or invalid version, or a
 * project newer than this Fennec.
 */
export function migrateDocuments(
  documents: ProjectDocuments,
  options: MigrateOptions = {},
): MigrationResult {
  const migrations = options.migrations ?? MIGRATIONS;
  const targetVersion = options.targetVersion ?? CURRENT_FORMAT_VERSION;
  const fromVersion = readFormatVersion(documents.get(MANIFEST_PATH), targetVersion);
  let current: ProjectDocuments = documents;
  const applied: string[] = [];
  for (let version = fromVersion; version < targetVersion; version++) {
    const migration = findMigration(migrations, version);
    const next = migration.migrate(cloneDocuments(current));
    next.set(MANIFEST_PATH, withVersion(next.get(MANIFEST_PATH), version + 1));
    current = next;
    applied.push(migration.description);
  }
  return { documents: current, fromVersion, applied };
}

function findMigration(migrations: readonly Migration[], from: number): Migration {
  const matches = migrations.filter((migration) => migration.from === from);
  if (matches.length !== 1) {
    // A programming error in Fennec itself, not a problem in the user's project.
    throw new Error(
      `Expected exactly one migration from format version ${from}, found ${matches.length}`,
    );
  }
  return matches[0] as Migration;
}

function withVersion(manifest: JsonValue | undefined, version: number): JsonValue {
  if (typeof manifest !== "object" || manifest === null || Array.isArray(manifest)) {
    throw new Error(`A migration removed or broke ${MANIFEST_PATH}`);
  }
  return { ...(manifest as Readonly<Record<string, JsonValue>>), formatVersion: version };
}

function cloneDocuments(documents: ProjectDocuments): Map<string, JsonValue> {
  return new Map([...documents].map(([path, value]) => [path, cloneJson(value)]));
}

function cloneJson(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(cloneJson);
  if (typeof value === "object" && value !== null) {
    const copy: Record<string, JsonValue> = {};
    for (const [key, item] of Object.entries(value)) {
      Object.defineProperty(copy, key, {
        value: cloneJson(item),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return copy;
  }
  return value;
}
