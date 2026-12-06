/**
 * Runs a schema on a parsed file and turns schema issues into located problems.
 */
import * as v from "valibot";
import { escapePointer } from "./canonical-json.ts";
import type { SourcePosition, SourcePositions } from "./json-parser.ts";
import { createProblem, type Problem } from "./problems.ts";

/** Result of validating one parsed value. */
export type ValidationResult<T> =
  | { readonly success: true; readonly output: T }
  | { readonly success: false; readonly problems: readonly Problem[] };

/**
 * Validates a value parsed from `file`. `positions` finds where values start, by JSON Pointer, so each problem points at the closest line and column.
 */
export function validateValue<T>(
  schema: v.GenericSchema<unknown, T>,
  value: unknown,
  file: string,
  positions: SourcePositions,
): ValidationResult<T> {
  // One problem per value: the first failed check of a pipe is enough to fix it.
  const result = v.safeParse(schema, value, { abortPipeEarly: true });
  if (result.success) return { success: true, output: result.output };
  const problems = result.issues.map((issue) => {
    const keys = (issue.path ?? []).map((item) => item.key as string | number);
    const position = findPosition(positions, keys);
    // A key problem is about its parent object, so the path names the parent.
    const pathKeys = isKeyIssue(issue) ? keys.slice(0, -1) : keys;
    const where = pathKeys.length === 0 ? "" : `${describePath(pathKeys)}: `;
    return createProblem(
      "invalid-value",
      { file, line: position?.line, column: position?.column },
      `${where}${describeIssue(issue)}`,
    );
  });
  return { success: false, problems };
}

/** A readable path such as `layers[0].name`. */
export function describePath(keys: readonly (string | number)[]): string {
  let path = "";
  for (const key of keys) {
    if (typeof key === "number") path += `[${key}]`;
    else if (/^[A-Za-z_$][\w$]*$/.test(key)) path += path === "" ? key : `.${key}`;
    else path += `[${JSON.stringify(key)}]`;
  }
  return path;
}

/** Tells whether an issue is an unknown or missing key of a strict object. */
function isKeyIssue(issue: v.GenericIssue): boolean {
  return (
    issue.type === "strict_object" &&
    issue.path !== undefined &&
    (issue.expected === "never" || issue.received === "undefined")
  );
}

function describeIssue(issue: v.GenericIssue): string {
  if (isKeyIssue(issue)) {
    const key = String(issue.path?.[issue.path.length - 1]?.key);
    if (issue.expected === "never") return `Unknown key "${key}". Remove it or fix its spelling`;
    return `Missing key "${key}"`;
  }
  return issue.message;
}

/** Position of the value at `keys`, or of its closest parent that has one. */
export function findPosition(
  positions: SourcePositions,
  keys: readonly (string | number)[],
): SourcePosition | undefined {
  for (let length = keys.length; length >= 0; length--) {
    const pointer = keys
      .slice(0, length)
      .map((key) => `/${escapePointer(String(key))}`)
      .join("");
    const position = positions.get(pointer);
    if (position !== undefined) return position;
  }
  return undefined;
}
