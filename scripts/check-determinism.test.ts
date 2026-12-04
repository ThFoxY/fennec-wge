import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkRepository, findViolations } from "./check-determinism.ts";

describe("findViolations", () => {
  it("flags every banned API with its line", () => {
    const source = [
      "const a = Math.random();",
      "const b = Date.now();",
      "const c = performance.now();",
      "const d = new Date();",
      "setTimeout(step, 16);",
    ].join("\n");
    expect(findViolations(source).map((v) => [v.line, v.api])).toEqual([
      [1, "Math.random"],
      [2, "Date.now"],
      [3, "performance.now"],
      [4, "new Date"],
      [5, "setTimeout"],
    ]);
  });

  it("ignores comment lines", () => {
    const source = "// Math.random is banned here\n * Date.now too\nconst x = rng.next();";
    expect(findViolations(source)).toEqual([]);
  });

  it("does not flag similar names", () => {
    expect(findViolations("const y = myMath.randomize(); const z = Dates.now;")).toEqual([]);
  });
});

describe("checkRepository", () => {
  it("passes on this repository", () => {
    expect(checkRepository(join(import.meta.dirname, ".."))).toEqual([]);
  });
});
