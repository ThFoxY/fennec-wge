import { readFixtureProject, withoutImages } from "@fennec-wge/test-utils";
import { describe, expect, it } from "vitest";
import * as format from "./index.ts";

describe("@fennec-wge/format public API", () => {
  it("loads, checks and saves a project through the package entry point", () => {
    const files = readFixtureProject("sample");
    const { project, problems } = format.loadProject(files);
    expect(problems).toEqual([]);
    if (project === undefined) throw new Error("The sample must load");
    expect(format.saveProject(project, files)).toEqual(withoutImages(files));
    expect(format.formatProject(files).write.size).toBe(0);
  });

  it("creates IDs that the schemas accept", () => {
    expect(format.isId(format.createId())).toBe(true);
  });

  it("exports no internal helper", () => {
    expect(Object.keys(format)).not.toContain("validateValue");
    expect(Object.keys(format)).not.toContain("checkConsistency");
  });
});
