/**
 * Canonical serializer for project files (docs/adr/0038).
 * Same value, same bytes, on every OS: sorted keys, two-space indentation, LF, final newline.
 */

/** A value JSON can represent. */
export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

/** Thrown when a value cannot be written as canonical JSON. */
export class CanonicalJsonError extends Error {
  /** JSON Pointer to the value that failed, `""` for the root. */
  readonly pointer: string;

  constructor(message: string, pointer: string) {
    super(`${message} (at ${pointer === "" ? "the root" : pointer}).`);
    this.name = "CanonicalJsonError";
    this.pointer = pointer;
  }
}

/** Serializes a value as a canonical JSON file: indented, keys sorted, final newline. */
export function toCanonicalJson(value: unknown): string {
  return `${write(value, "", "\n", new Set())}\n`;
}

/** Serializes a value as one canonical JSON Lines record: compact, keys sorted, no newline. */
export function toCanonicalJsonLine(value: unknown): string {
  return write(value, "", "", new Set());
}

/**
 * Serializes records as a canonical JSON Lines file, in the given order. Each line ends with
 * LF; no records gives an empty string.
 */
export function toCanonicalJsonLines(records: readonly unknown[]): string {
  return records.map((record, index) => `${write(record, `/${index}`, "", new Set())}\n`).join("");
}

/**
 * Writes one value. `newline` is `""` for compact output, or the newline plus the current
 * indentation for pretty output. `ancestors` holds the objects being written, to catch cycles.
 */
function write(value: unknown, pointer: string, newline: string, ancestors: Set<object>): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number":
      return writeNumber(value, pointer);
    case "string":
      return JSON.stringify(value);
    case "object": {
      if (ancestors.has(value)) {
        throw new CanonicalJsonError("Cannot write a value that contains itself", pointer);
      }
      ancestors.add(value);
      const text = Array.isArray(value)
        ? writeArray(value, pointer, newline, ancestors)
        : writeObject(value, pointer, newline, ancestors);
      ancestors.delete(value);
      return text;
    }
    default:
      throw new CanonicalJsonError(`Cannot write a value of type ${typeof value} as JSON`, pointer);
  }
}

function writeNumber(value: number, pointer: string): string {
  if (!Number.isFinite(value)) {
    throw new CanonicalJsonError(`Cannot write ${String(value)} as JSON`, pointer);
  }
  // JSON.stringify gives the shortest form that reads back to the same number, and "0" for -0.
  return JSON.stringify(value);
}

function writeArray(
  values: readonly unknown[],
  pointer: string,
  newline: string,
  ancestors: Set<object>,
): string {
  if (values.length === 0) return "[]";
  const inner = newline === "" ? "" : `${newline}  `;
  const items: string[] = [];
  for (let index = 0; index < values.length; index++) {
    // A hole in a sparse array would give "[1,,2]", which is not JSON.
    if (!(index in values)) {
      throw new CanonicalJsonError("Cannot write an array with holes", `${pointer}/${index}`);
    }
    items.push(write(values[index], `${pointer}/${index}`, inner, ancestors));
  }
  return newline === "" ? `[${items.join(",")}]` : `[${inner}${items.join(`,${inner}`)}${newline}]`;
}

function writeObject(
  value: object,
  pointer: string,
  newline: string,
  ancestors: Set<object>,
): string {
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new CanonicalJsonError("Only plain objects can be written as JSON", pointer);
  }
  const record = value as Record<string, unknown>;
  // Default sort compares UTF-16 code units: the same order on every platform and locale.
  const keys = Object.keys(record).sort();
  if (keys.length === 0) return "{}";
  const inner = newline === "" ? "" : `${newline}  `;
  const separator = newline === "" ? ":" : ": ";
  const entries = keys.map((key) => {
    const child = `${pointer}/${escapePointer(key)}`;
    const item = record[key];
    if (item === undefined) {
      throw new CanonicalJsonError("Cannot write undefined as JSON; omit the key", child);
    }
    return `${JSON.stringify(key)}${separator}${write(item, child, inner, ancestors)}`;
  });
  return newline === ""
    ? `{${entries.join(",")}}`
    : `{${inner}${entries.join(`,${inner}`)}${newline}}`;
}

/** Escapes one JSON Pointer segment (RFC 6901). */
export function escapePointer(segment: string): string {
  return segment.replaceAll("~", "~0").replaceAll("/", "~1");
}
