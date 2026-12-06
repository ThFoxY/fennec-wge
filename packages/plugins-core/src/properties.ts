/**
 * Helpers that read object properties and collect every problem found, with its path.
 */
import type { ImageSettings, JsonValue, PropertyIssue } from "@fennec-wge/runtime";

/** A path from `properties` down to a value. */
export type PropertyPath = readonly (string | number)[];

/** Collects the problems found while reading properties. */
export class IssueList {
  readonly issues: PropertyIssue[] = [];

  invalid(path: PropertyPath, message: string): undefined {
    this.issues.push({ path, message, code: "invalid-value" });
    return undefined;
  }

  missing(path: PropertyPath, message: string): undefined {
    this.issues.push({ path, message, code: "broken-reference" });
    return undefined;
  }
}

/**
 * Reads a JSON object with exactly the keys given: `true` for a required key, `false` for
 * an optional one. Reports missing and unknown keys.
 */
export function readObject(
  value: JsonValue | undefined,
  path: PropertyPath,
  keys: Readonly<Record<string, boolean>>,
  issues: IssueList,
): Readonly<Record<string, JsonValue>> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return issues.invalid(path, "Expected a JSON object { … }");
  }
  const object = value as Readonly<Record<string, JsonValue>>;
  let valid = true;
  for (const [key, required] of Object.entries(keys)) {
    if (required && !Object.hasOwn(object, key)) {
      issues.invalid(path, `Missing key "${key}"`);
      valid = false;
    }
  }
  for (const key of Object.keys(object)) {
    if (!Object.hasOwn(keys, key)) {
      issues.invalid(path, `Unknown key "${key}". Remove it or fix its spelling`);
      valid = false;
    }
  }
  return valid ? object : undefined;
}

/** Reads a number above `above` and at most `max`. */
export function readNumber(
  value: JsonValue | undefined,
  path: PropertyPath,
  above: number,
  max: number,
  issues: IssueList,
): number | undefined {
  if (typeof value !== "number" || !(value > above) || value > max) {
    return issues.invalid(path, `Expected a number above ${above} and at most ${max}`);
  }
  return value;
}

/** Reads `true` or `false`. */
export function readBoolean(
  value: JsonValue | undefined,
  path: PropertyPath,
  issues: IssueList,
): boolean | undefined {
  if (typeof value !== "boolean") return issues.invalid(path, "Expected true or false");
  return value;
}

/** Reads a text of 1 to `maxLength` characters. */
export function readName(
  value: JsonValue | undefined,
  path: PropertyPath,
  issues: IssueList,
  maxLength = 64,
): string | undefined {
  if (typeof value !== "string" || value.length === 0 || value.length > maxLength) {
    return issues.invalid(path, `Expected a name of 1 to ${maxLength} characters`);
  }
  return value;
}

/** A picture: a plain image, or one cell of an image's grid. */
export interface Picture {
  /** Path of the image, such as `assets/sprites/hero.png`. */
  readonly image: string;
  /** Cell of the image's grid, from 0; null for a plain image. */
  readonly cell: number | null;
}

/**
 * Reads `{ "image": path }` for a plain image, or `{ "image": path, "cell": n }` for a cell
 * of a grid. The image must exist, and the cell must be in its grid.
 */
export function readPicture(
  value: JsonValue | undefined,
  path: PropertyPath,
  images: ReadonlyMap<string, ImageSettings>,
  issues: IssueList,
): Picture | undefined {
  const object = readObject(value, path, { image: true, cell: false }, issues);
  if (object === undefined) return undefined;
  const image = object["image"];
  if (typeof image !== "string") {
    return issues.invalid([...path, "image"], "Expected the path of an image");
  }
  const settings = images.get(image);
  if (settings === undefined) {
    return issues.missing(
      [...path, "image"],
      `There is no image ${image} in the project. Images go in assets/`,
    );
  }
  const cell = object["cell"];
  if (settings.grid === null) {
    if (cell === undefined) return { image, cell: null };
    return issues.invalid(
      [...path, "cell"],
      `${image} is a plain image, with no cells: remove "cell"`,
    );
  }
  const count = settings.grid.columns * settings.grid.rows;
  if (typeof cell !== "number" || !Number.isInteger(cell) || cell < 0 || cell >= count) {
    return issues.invalid(
      cell === undefined ? path : [...path, "cell"],
      `${image} is a grid of ${count} cells: give "cell", a whole number from 0 to ${count - 1}`,
    );
  }
  return { image, cell };
}
