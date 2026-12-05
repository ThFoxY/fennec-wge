import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, parse } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  checkTarget,
  fileSystem,
  insideFolder,
  isInside,
  ProjectFolderError,
  toProjectPath,
} from "./file-system.ts";

const temporaryFolders: string[] = [];

afterEach(() => {
  for (const folder of temporaryFolders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function temporaryFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "fennec-"));
  temporaryFolders.push(folder);
  return folder;
}

/** A system error such as Node.js throws, with a code and an absolute path in its message. */
function systemError(code: string): Error {
  return Object.assign(new Error(`${code}: failed, open '/home/someone/secret/file'`), { code });
}

describe("fileSystem", () => {
  it("returns what the call returns", () => {
    expect(fileSystem("read x", () => 42)).toBe(42);
  });

  it("turns a system error into a short reason, without the absolute path", () => {
    const call = () =>
      fileSystem("read objects/a.object.json", () => {
        throw systemError("ENOENT");
      });
    expect(call).toThrow(ProjectFolderError);
    expect(call).toThrow(/^Cannot read objects\/a\.object\.json: it does not exist$/);
  });

  it("gives the code of a system error it has no reason for", () => {
    expect(() =>
      fileSystem("read x", () => {
        throw systemError("EWEIRD");
      }),
    ).toThrow(/^Cannot read x: EWEIRD$/);
  });

  it("throws any other error unchanged, since it is a bug", () => {
    const bug = new TypeError("bug");
    expect(() =>
      fileSystem("read x", () => {
        throw bug;
      }),
    ).toThrow(bug);
  });
});

describe("isInside", () => {
  it("accepts a path strictly inside the folder", () => {
    const folder = temporaryFolder();
    expect(isInside(folder, join(folder, "a"))).toBe(true);
    expect(isInside(folder, folder)).toBe(false);
    expect(isInside(join(folder, "b"), join(folder, "bc"))).toBe(false);
  });

  it("works when the folder is the root of a drive", () => {
    const root = parse(process.cwd()).root;
    expect(isInside(root, join(root, "project"))).toBe(true);
  });
});

describe("insideFolder", () => {
  it("resolves a project path inside the folder", () => {
    const folder = temporaryFolder();
    expect(insideFolder(folder, "objects/a.object.json")).toBe(
      join(folder, "objects", "a.object.json"),
    );
  });

  it.each(["../outside.json", "objects/../../outside.json", "objects\\a.json", ".", ""])(
    "refuses %j",
    (path) => {
      expect(() => insideFolder(temporaryFolder(), path)).toThrow(ProjectFolderError);
    },
  );
});

describe("toProjectPath", () => {
  it("gives a path relative to the folder, with /", () => {
    const folder = temporaryFolder();
    expect(toProjectPath(folder, join(folder, "scenes", "a"))).toBe("scenes/a");
    expect(toProjectPath(folder, folder)).toBe(".");
  });
});

describe("checkTarget", () => {
  it("accepts a file that does not exist yet, or a regular file", () => {
    const folder = temporaryFolder();
    expect(checkTarget(folder, "scenes/a/scene.json", "write")).toBe(
      join(folder, "scenes", "a", "scene.json"),
    );
    mkdirSync(join(folder, "objects"));
    writeFileSync(join(folder, "objects", "a.object.json"), "{}");
    expect(checkTarget(folder, "objects/a.object.json", "remove")).toBe(
      join(folder, "objects", "a.object.json"),
    );
  });

  it("refuses a target that is a folder", () => {
    const folder = temporaryFolder();
    mkdirSync(join(folder, ".gitignore"));
    expect(() => checkTarget(folder, ".gitignore", "write")).toThrow(
      /^Cannot write \.gitignore: it is not a regular file$/,
    );
  });

  it("refuses a path through a file", () => {
    const folder = temporaryFolder();
    writeFileSync(join(folder, "scenes"), "");
    expect(() => checkTarget(folder, "scenes/a/scene.json", "write")).toThrow(
      /^Cannot write scenes\/a\/scene\.json: scenes is not a folder$/,
    );
  });

  it("refuses a path outside the folder", () => {
    expect(() => checkTarget(temporaryFolder(), "../a", "remove")).toThrow(/outside/);
  });
});
