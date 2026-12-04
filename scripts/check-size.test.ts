import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkBudgets, formatBytes, gzipSizeOfDir } from "./check-size.ts";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "fennec-size-"));
  mkdirSync(join(root, "dist", "nested"), { recursive: true });
  writeFileSync(join(root, "dist", "index.js"), "export const a = 1;\n".repeat(50));
  writeFileSync(join(root, "dist", "nested", "b.js"), "export const b = 2;\n");
  writeFileSync(join(root, "dist", "index.js.map"), "x".repeat(10_000));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("check-size", () => {
  it("sums gzip sizes of .js files only", () => {
    const size = gzipSizeOfDir(join(root, "dist"));
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThan(500);
  });

  it("passes under budget and fails over budget", () => {
    expect(checkBudgets(root, [{ name: "a", path: "dist", maxGzipBytes: 10_000 }]).ok).toBe(true);
    expect(checkBudgets(root, [{ name: "a", path: "dist", maxGzipBytes: 1 }]).ok).toBe(false);
  });

  it("fails when the build output is missing", () => {
    const result = checkBudgets(root, [{ name: "a", path: "missing", maxGzipBytes: 1 }]);
    expect(result.ok).toBe(false);
    expect(result.lines[0]).toContain("Run `pnpm build` first");
  });

  it("formats bytes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KiB");
  });
});
