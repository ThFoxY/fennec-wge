import { defaultClientConditions, defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";

// Workspace packages export their TypeScript sources under the "@fennec-wge/source"
// condition (see docs/adr/0032-workspace-package-conventions.md), so tests never need a
// prior build.
const sourceCondition = "@fennec-wge/source";

export default defineConfig({
  resolve: {
    conditions: [sourceCondition, ...defaultClientConditions],
  },
  ssr: {
    resolve: {
      conditions: [sourceCondition, ...defaultServerConditions],
    },
  },
  test: {
    include: [
      "packages/*/src/**/*.test.ts",
      "apps/demo/src/**/*.test.ts",
      "apps/editor/src/**/*.test.ts",
      "scripts/**/*.test.ts",
      ".claude/hooks/**/*.test.ts",
    ],
    coverage: {
      provider: "v8",
      // Coverage gates product code only. Repository scripts are tested but not gated.
      include: ["packages/*/src/**/*.ts"],
      exclude: ["**/*.test.ts"],
      reporter: ["text", "html", "json-summary"],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },
  },
});
