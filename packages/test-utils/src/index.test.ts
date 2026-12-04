import { describe, expect, it } from "vitest";
import { packageName } from "./index.ts";

describe("@fennec-wge/test-utils", () => {
  it("exposes its package name", () => {
    expect(packageName).toBe("@fennec-wge/test-utils");
  });
});
