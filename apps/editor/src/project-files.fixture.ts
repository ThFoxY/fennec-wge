/** Test helper: the sample fixture project as files with their real bytes. */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fixtureProjectPath } from "@fennec-wge/test-utils";

/** Every file of the sample project, by project path, images included. */
export function sampleFiles(): Map<string, Uint8Array<ArrayBuffer>> {
  const folder = fixtureProjectPath("sample");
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
