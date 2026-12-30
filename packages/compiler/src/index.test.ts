import { describe, expect, it } from "vitest";
import * as compiler from "./index.ts";

describe("@fennec-wge/compiler public API", () => {
  it("exports exactly its public API, so every change to it shows in review", () => {
    expect(Object.keys(compiler).sort()).toEqual([
      "FUNCTION_NAMES",
      "SECTION_ICONS",
      "addEventIds",
      "checkEventSheet",
      "compileEventSheet",
      "createEventsCheck",
      "findObjectReferences",
      "formatEventLine",
      "formatEventSheet",
      "formatExpression",
      "formatObjectName",
      "formatOwner",
      "parseEventLine",
      "parseEventSheet",
      "renameInSheet",
    ]);
  });
});
