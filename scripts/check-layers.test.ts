import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  checkImports,
  checkManifest,
  checkWorkspace,
  extractImports,
  type WorkspacePackage,
} from "./check-layers.ts";

function pkg(name: string, overrides: Partial<WorkspacePackage> = {}): WorkspacePackage {
  return {
    name,
    dir: join("/repo/packages", name.replace("@fennec-wge/", "")),
    dependencies: {},
    devDependencies: {},
    peerDependencies: {},
    ...overrides,
  };
}

describe("checkManifest", () => {
  it("accepts a dependency on a lower layer", () => {
    const compiler = pkg("@fennec-wge/compiler", {
      dependencies: { "@fennec-wge/runtime": "workspace:*" },
    });
    expect(checkManifest(compiler)).toEqual([]);
  });

  it("accepts a dependency inside the same layer", () => {
    const plugins = pkg("@fennec-wge/plugins-core", {
      dependencies: { "@fennec-wge/runtime": "workspace:*" },
    });
    expect(checkManifest(plugins)).toEqual([]);
  });

  it("rejects a dependency on a higher layer", () => {
    const runtime = pkg("@fennec-wge/runtime", {
      dependencies: { "@fennec-wge/format": "workspace:*" },
    });
    expect(checkManifest(runtime)).toEqual([
      expect.stringContaining("may not depend on @fennec-wge/format"),
    ]);
  });

  it("rejects test-utils outside devDependencies", () => {
    const format = pkg("@fennec-wge/format", {
      dependencies: { "@fennec-wge/test-utils": "workspace:*" },
    });
    expect(checkManifest(format)).toEqual([expect.stringContaining("must be in devDependencies")]);
  });

  it("accepts test-utils in devDependencies", () => {
    const format = pkg("@fennec-wge/format", {
      devDependencies: { "@fennec-wge/test-utils": "workspace:*" },
    });
    expect(checkManifest(format)).toEqual([]);
  });

  it("rejects a package without a layer", () => {
    expect(checkManifest(pkg("@fennec-wge/unknown"))).toEqual([
      expect.stringContaining("no layer assigned"),
    ]);
  });

  it("ignores third-party dependencies", () => {
    const runtime = pkg("@fennec-wge/runtime", { dependencies: { valibot: "^1.0.0" } });
    expect(checkManifest(runtime)).toEqual([]);
  });
});

describe("extractImports", () => {
  it("finds static, type-only, re-export and dynamic imports", () => {
    const source = [
      'import { a } from "./a.ts";',
      'import type { B } from "@fennec-wge/format";',
      'export { c } from "../c.ts";',
      'import "./side-effect.ts";',
      'const d = await import("@fennec-wge/runtime");',
    ].join("\n");
    expect(extractImports(source)).toEqual([
      "./a.ts",
      "@fennec-wge/format",
      "../c.ts",
      "./side-effect.ts",
      "@fennec-wge/runtime",
    ]);
  });
});

describe("checkImports", () => {
  const compiler = pkg("@fennec-wge/compiler", {
    dependencies: { "@fennec-wge/format": "workspace:*" },
  });
  const file = join(compiler.dir, "src", "parser", "parse.ts");

  it("accepts declared internal packages and local relative imports", () => {
    const source = 'import { x } from "@fennec-wge/format";\nimport { y } from "../index.ts";';
    expect(checkImports(compiler, file, source)).toEqual([]);
  });

  it("rejects undeclared internal packages", () => {
    const source = 'import { x } from "@fennec-wge/runtime/sub";';
    expect(checkImports(compiler, file, source)).toEqual([
      expect.stringContaining("imports @fennec-wge/runtime"),
    ]);
  });

  it("rejects relative imports that leave the package", () => {
    const source = 'import { x } from "../../../runtime/src/index.ts";';
    expect(checkImports(compiler, file, source)).toEqual([
      expect.stringContaining("leaves the package"),
    ]);
  });
});

describe("checkWorkspace", () => {
  it("passes on this repository", () => {
    expect(checkWorkspace(join(import.meta.dirname, ".."))).toEqual([]);
  });
});
