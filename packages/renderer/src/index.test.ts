import { describe, expect, it } from "vitest";
import { packageName } from "./index.ts";

describe("@fennec-wge/renderer", () => {
  it("exposes its package name", () => {
    expect(packageName).toBe("@fennec-wge/renderer");
  });
});
