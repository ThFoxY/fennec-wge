/** Test helper: the sample fixture project as files with their real bytes. */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fixtureProjectPath } from "@fennec-wge/test-utils";

/** Every file of the sample project, by project path, images included. */
export const sampleFiles = () => filesOf(fixtureProjectPath("sample"));

/** Every file of a project on the disk, by project path. */
export function filesOf(folder: string): Map<string, Uint8Array<ArrayBuffer>> {
  return new Map(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((path) => [
        relative(folder, path).split(sep).join("/"),
        new Uint8Array(readFileSync(path)),
      ]),
  );
}
