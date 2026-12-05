/**
 * Fixture game projects, stored as real folders in `fixtures/projects/`.
 */
import { cpSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** Names of the fixture projects. */
export const FIXTURE_PROJECTS = ["sample"] as const;

/**
 * A fixture project.
 * - `sample`: a small valid platformer in canonical form (4 objects, 2 scenes).
 */
export type FixtureProject = (typeof FIXTURE_PROJECTS)[number];

// Works from src/ (tests) and from dist/ (built), which both sit next to fixtures/.
const FIXTURES_ROOT = fileURLToPath(new URL("../fixtures/projects/", import.meta.url));

/** Absolute path of a fixture project's folder. */
export function fixtureProjectPath(name: FixtureProject): string {
  return join(FIXTURES_ROOT, name);
}

/**
 * Reads every file of a folder as UTF-8 text, by path relative to the folder with `/`
 * separators, sorted by path.
 */
export function readFolderFiles(folder: string): Map<string, string> {
  const paths = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .sort();
  return new Map(paths.map((path) => [path, readFileSync(join(folder, path), "utf8")]));
}

/** Reads every file of a fixture project, as `readFolderFiles` does. */
export function readFixtureProject(name: FixtureProject): Map<string, string> {
  return readFolderFiles(fixtureProjectPath(name));
}

/** Copies a fixture project into `target`, for tests that change files on disk. */
export function copyFixtureProject(name: FixtureProject, target: string): void {
  cpSync(fixtureProjectPath(name), target, { recursive: true });
}
