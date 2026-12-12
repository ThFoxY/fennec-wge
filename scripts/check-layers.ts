/**
 * Enforces the layer boundaries described in ARCHITECTURE.md and docs/adr/0033.
 *
 * Checks, for every workspace package:
 * 1. it has a layer assigned in PACKAGE_LAYERS;
 * 2. its internal dependencies (package.json) only point to allowed layers;
 * 3. its sources only import internal packages it declares, and never reach
 *    into another package through a relative path.
 *
 * Usage: node scripts/check-layers.ts
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

export type Layer = "runtime" | "project" | "authoring" | "output" | "support" | "tooling";

/** Layer of every workspace package. A new package must be added here. */
export const PACKAGE_LAYERS: Readonly<Record<string, Layer>> = {
  "@fennec-wge/runtime": "runtime",
  "@fennec-wge/renderer": "runtime",
  "@fennec-wge/plugins-core": "runtime",
  "@fennec-wge/format": "project",
  "@fennec-wge/compiler": "project",
  "@fennec-wge/cli": "authoring",
  "@fennec-wge/editor": "authoring",
  "@fennec-wge/desktop": "authoring",
  "@fennec-wge/player": "output",
  "@fennec-wge/test-utils": "support",
  "@fennec-wge/docs": "tooling",
  "@fennec-wge/demo": "tooling",
};

/** Which layers each layer may depend on (same layer included). */
export const ALLOWED_DEPENDENCIES: Readonly<Record<Layer, readonly Layer[]>> = {
  runtime: ["runtime"],
  project: ["project", "runtime"],
  authoring: ["authoring", "project", "runtime"],
  output: ["runtime"],
  support: ["project", "runtime"],
  tooling: ["authoring", "project", "runtime"],
};

const INTERNAL_SCOPE = "@fennec-wge/";

export interface WorkspacePackage {
  name: string;
  dir: string;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  peerDependencies: Record<string, string>;
}

/** Checks the manifest of one package. Returns human-readable errors. */
export function checkManifest(pkg: WorkspacePackage): string[] {
  const errors: string[] = [];
  const layer = PACKAGE_LAYERS[pkg.name];
  if (layer === undefined) {
    return [`${pkg.name}: no layer assigned. Add it to PACKAGE_LAYERS in scripts/check-layers.ts.`];
  }
  const runtimeDeps = { ...pkg.dependencies, ...pkg.peerDependencies };
  const allDeps = { ...runtimeDeps, ...pkg.devDependencies };
  for (const dep of Object.keys(allDeps)) {
    if (!dep.startsWith(INTERNAL_SCOPE)) continue;
    const depLayer = PACKAGE_LAYERS[dep];
    if (depLayer === undefined) {
      errors.push(`${pkg.name}: depends on ${dep}, which has no layer assigned.`);
      continue;
    }
    if (depLayer === "tooling") {
      errors.push(`${pkg.name}: depends on ${dep}; nothing may depend on a tooling package.`);
      continue;
    }
    if (depLayer === "support") {
      if (dep in runtimeDeps) {
        errors.push(`${pkg.name}: ${dep} is test-only and must be in devDependencies.`);
      }
      continue;
    }
    if (!ALLOWED_DEPENDENCIES[layer].includes(depLayer)) {
      errors.push(
        `${pkg.name} (${layer} layer) may not depend on ${dep} (${depLayer} layer). ` +
          `Allowed layers: ${ALLOWED_DEPENDENCIES[layer].join(", ")}.`,
      );
    }
  }
  return errors;
}

const IMPORT_PATTERN =
  /(?:\bimport\s*(?:type\s+)?(?:[\w*{}\s,$]+\s+from\s+)?|\bexport\s+(?:type\s+)?[\w*{}\s,$]+\s+from\s+|\bimport\s*\(\s*)["']([^"']+)["']/g;

/** Extracts the module specifiers imported by a source file. */
export function extractImports(source: string): string[] {
  return Array.from(source.matchAll(IMPORT_PATTERN), (match) => match[1] ?? "");
}

/** Checks the imports of one source file of a package. */
export function checkImports(pkg: WorkspacePackage, filePath: string, source: string): string[] {
  const errors: string[] = [];
  const declared = new Set([
    ...Object.keys(pkg.dependencies),
    ...Object.keys(pkg.devDependencies),
    ...Object.keys(pkg.peerDependencies),
  ]);
  const shownPath = relative(process.cwd(), filePath).replaceAll("\\", "/");
  for (const specifier of extractImports(source)) {
    if (specifier.startsWith(INTERNAL_SCOPE)) {
      const target = specifier.split("/").slice(0, 2).join("/");
      if (target !== pkg.name && !declared.has(target)) {
        errors.push(`${shownPath}: imports ${target}, which ${pkg.name} does not declare.`);
      }
    } else if (specifier.startsWith(".")) {
      const target = resolve(dirname(filePath), specifier);
      const fromRoot = relative(pkg.dir, target);
      if (fromRoot.startsWith("..")) {
        errors.push(
          `${shownPath}: relative import "${specifier}" leaves the package. ` +
            "Import the other package by name instead.",
        );
      }
    }
  }
  return errors;
}

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

function asRecord(value: unknown): Record<string, string> {
  return (value ?? {}) as Record<string, string>;
}

/** Loads every workspace package under apps/ and packages/. */
export function loadWorkspace(root: string): WorkspacePackage[] {
  const packages: WorkspacePackage[] = [];
  for (const group of ["apps", "packages"]) {
    const groupDir = join(root, group);
    if (!existsSync(groupDir)) continue;
    for (const entry of readdirSync(groupDir).sort()) {
      const manifestPath = join(groupDir, entry, "package.json");
      if (!existsSync(manifestPath)) continue;
      const manifest = readJson(manifestPath);
      packages.push({
        name: String(manifest["name"]),
        dir: join(groupDir, entry),
        dependencies: asRecord(manifest["dependencies"]),
        devDependencies: asRecord(manifest["devDependencies"]),
        peerDependencies: asRecord(manifest["peerDependencies"]),
      });
    }
  }
  return packages;
}

function listSourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir).sort()) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      files.push(...listSourceFiles(path));
    } else if (/\.(?:ts|tsx|mts|js|jsx|mjs)$/.test(entry)) {
      files.push(path);
    }
  }
  return files;
}

/** Runs every check on the workspace at `root`. */
export function checkWorkspace(root: string): string[] {
  const errors: string[] = [];
  for (const pkg of loadWorkspace(root)) {
    errors.push(...checkManifest(pkg));
    for (const file of listSourceFiles(join(pkg.dir, "src"))) {
      errors.push(...checkImports(pkg, file, readFileSync(file, "utf8")));
    }
  }
  return errors;
}

if (import.meta.main) {
  const errors = checkWorkspace(process.cwd());
  if (errors.length > 0) {
    console.error(`Layer check failed with ${errors.length} error(s):`);
    for (const error of errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  console.log("Layer check passed.");
}
