/**
 * Strict JSON parser for project files (docs/adr/0038). Unlike `JSON.parse`, it reports the
 * line and column of errors, rejects duplicated keys (which a Git merge can produce) and
 * tells where any value starts, so schema errors can point at a line.
 *
 * Positions are kept compact, since project files are untrusted: one character offset per
 * value, in a tree shaped like the value, plus the offset of each line. Memory stays
 * proportional to the file, and finding a position walks the tree once.
 */
import type { JsonValue } from "./canonical-json.ts";

/** A place in a text file. Line and column start at 1; columns count UTF-16 code units. */
export interface SourcePosition {
  readonly line: number;
  readonly column: number;
}

/** Finds where a value starts, by JSON Pointer (`""` for the root, `/layers/0/id`). */
export interface SourcePositions {
  get(pointer: string): SourcePosition | undefined;
}

/** Why a text is not valid JSON. */
export type JsonParseErrorCode = "json-syntax" | "duplicate-key";

/** Thrown when a text is not valid JSON. */
export class JsonParseError extends Error {
  readonly code: JsonParseErrorCode;
  readonly line: number;
  readonly column: number;

  constructor(code: JsonParseErrorCode, message: string, position: SourcePosition) {
    super(message);
    this.name = "JsonParseError";
    this.code = code;
    this.line = position.line;
    this.column = position.column;
  }
}

/** A parsed JSON document, and where each of its values starts. */
export interface ParsedJson {
  readonly value: JsonValue;
  readonly positions: SourcePositions;
}

/** One record of a JSON Lines file. */
export interface ParsedJsonLine extends ParsedJson {
  /** Line number of the record in the file, from 1. */
  readonly line: number;
}

/** Deepest nesting accepted, so a hostile file cannot overflow the stack. */
export const MAX_JSON_DEPTH = 128;

/** Longest text accepted, in UTF-16 code units (32 Mi), so a file cannot exhaust memory. */
export const MAX_JSON_LENGTH = 32 * 1024 * 1024;

/** Most records accepted in a JSON Lines file, for the same reason. */
export const MAX_JSON_LINES = 1_000_000;

/** Parses a JSON document. A leading byte order mark is skipped. */
export function parseJson(text: string): ParsedJson {
  checkLength(text);
  return new Parser(text, 1).parseDocument();
}

/**
 * Parses a JSON Lines file: one JSON value per line. Blank lines are skipped. Line endings
 * may be LF or CRLF.
 */
export function parseJsonLines(text: string): ParsedJsonLine[] {
  checkLength(text);
  const records: ParsedJsonLine[] = [];
  for (const [index, lineText] of text.split("\n").entries()) {
    const content = index === 0 ? lineText.replace(/^\uFEFF/, "") : lineText;
    if (content.trim() === "") continue;
    const line = index + 1;
    if (records.length === MAX_JSON_LINES) {
      throw new JsonParseError(
        "json-syntax",
        `This file has more than ${MAX_JSON_LINES} records; Fennec reads up to that many`,
        { line, column: 1 },
      );
    }
    const { value, positions } = new Parser(content, line).parseDocument();
    records.push({ value, positions, line });
  }
  return records;
}

function checkLength(text: string): void {
  if (text.length > MAX_JSON_LENGTH) {
    throw new JsonParseError(
      "json-syntax",
      `This file is too large: Fennec reads project files up to ${MAX_JSON_LENGTH / 1024 / 1024} MiB`,
      { line: 1, column: 1 },
    );
  }
}

/**
 * Where a value starts: the offset of a scalar or empty container, or a container's offset
 * and its children's trees (with the keys of an object, in the same order).
 */
type PositionTree = number | PositionBranch;

interface PositionBranch {
  readonly offset: number;
  readonly keys?: readonly string[];
  readonly children: readonly PositionTree[];
}

const ARRAY_INDEX = /^(?:0|[1-9]\d*)$/;

/** Finds positions in the tree, then turns offsets into lines and columns. */
class TreePositions implements SourcePositions {
  private readonly tree: PositionTree;
  private readonly lineStarts: readonly number[];
  private readonly firstLine: number;

  constructor(tree: PositionTree, lineStarts: readonly number[], firstLine: number) {
    this.tree = tree;
    this.lineStarts = lineStarts;
    this.firstLine = firstLine;
  }

  get(pointer: string): SourcePosition | undefined {
    if (pointer !== "" && !pointer.startsWith("/")) return undefined;
    let node = this.tree;
    const segments = pointer === "" ? [] : pointer.slice(1).split("/");
    for (const segment of segments) {
      if (typeof node === "number") return undefined;
      const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
      const index =
        node.keys === undefined
          ? ARRAY_INDEX.test(key)
            ? Number(key)
            : -1
          : node.keys.indexOf(key);
      const child = node.children[index];
      if (child === undefined) return undefined;
      node = child;
    }
    return this.toPosition(typeof node === "number" ? node : node.offset);
  }

  private toPosition(offset: number): SourcePosition {
    // Binary search for the last line that starts at or before the offset.
    let low = 0;
    let high = this.lineStarts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if ((this.lineStarts[middle] ?? 0) <= offset) low = middle;
      else high = middle - 1;
    }
    return { line: this.firstLine + low, column: offset - (this.lineStarts[low] ?? 0) + 1 };
  }
}

const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const ESCAPES: Readonly<Record<string, string>> = {
  '"': '"',
  "\\": "\\",
  "/": "/",
  b: "\b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
};

class Parser {
  private readonly text: string;
  private readonly firstLine: number;
  private index = 0;
  private line: number;
  private lineStart = 0;
  /** Offset of each line's first character. */
  private readonly lineStarts: number[];
  /** Position tree of the value parsed last. */
  private tree: PositionTree = 0;

  constructor(text: string, firstLine: number) {
    this.text = text;
    this.firstLine = firstLine;
    this.line = firstLine;
    if (text.startsWith("\uFEFF")) {
      this.index = 1;
      this.lineStart = 1;
    }
    this.lineStarts = [this.lineStart];
  }

  parseDocument(): ParsedJson {
    this.skipWhitespace();
    if (this.index >= this.text.length) this.fail("The file is empty; expected a JSON value");
    const value = this.parseValue(0);
    this.skipWhitespace();
    if (this.index < this.text.length) {
      this.fail(`Unexpected ${this.describeCurrent()} after the JSON value`);
    }
    return { value, positions: new TreePositions(this.tree, this.lineStarts, this.firstLine) };
  }

  private position(): SourcePosition {
    return { line: this.line, column: this.index - this.lineStart + 1 };
  }

  private fail(message: string, position = this.position()): never {
    throw new JsonParseError("json-syntax", message, position);
  }

  private describeCurrent(): string {
    if (this.index >= this.text.length) return "end of file";
    const char = this.text[this.index];
    // JSON.stringify would print a double quote as "\"", which is hard to read.
    return char === '"' ? `character '"'` : `character ${JSON.stringify(char)}`;
  }

  private skipWhitespace(): void {
    while (this.index < this.text.length) {
      const char = this.text[this.index];
      if (char === "\n") {
        this.index++;
        this.line++;
        this.lineStart = this.index;
        this.lineStarts.push(this.index);
      } else if (char === " " || char === "\t" || char === "\r") {
        this.index++;
      } else {
        return;
      }
    }
  }

  /** Parses one value and sets `tree` to its positions. `depth` counts the enclosing containers. */
  private parseValue(depth: number): JsonValue {
    const offset = this.index;
    const char = this.text[this.index];
    let value: JsonValue;
    switch (char) {
      case "{":
        return this.parseObject(depth + 1, offset);
      case "[":
        return this.parseArray(depth + 1, offset);
      case '"':
        value = this.parseString();
        break;
      case "t":
        value = this.parseLiteral("true", true);
        break;
      case "f":
        value = this.parseLiteral("false", false);
        break;
      case "n":
        value = this.parseLiteral("null", null);
        break;
      default:
        value = this.parseNumber();
    }
    this.tree = offset;
    return value;
  }

  private checkDepth(depth: number): void {
    if (depth > MAX_JSON_DEPTH) {
      this.fail(`Values are nested more than ${MAX_JSON_DEPTH} levels deep`);
    }
  }

  private parseObject(depth: number, offset: number): JsonValue {
    this.checkDepth(depth);
    this.index++;
    const result: Record<string, JsonValue> = {};
    const keys: string[] = [];
    const children: PositionTree[] = [];
    this.skipWhitespace();
    if (this.text[this.index] === "}") {
      this.index++;
      this.tree = offset;
      return result;
    }
    for (;;) {
      this.skipWhitespace();
      if (this.text[this.index] !== '"') {
        this.fail(`Expected a key in double quotes, found ${this.describeCurrent()}`);
      }
      const keyPosition = this.position();
      const key = this.parseString();
      if (Object.hasOwn(result, key)) {
        throw new JsonParseError(
          "duplicate-key",
          `The key ${JSON.stringify(key)} appears twice in the same object`,
          keyPosition,
        );
      }
      this.skipWhitespace();
      if (this.text[this.index] !== ":") {
        this.fail(`Expected ":" after the key, found ${this.describeCurrent()}`);
      }
      this.index++;
      this.skipWhitespace();
      const value = this.parseValue(depth);
      // defineProperty keeps a "__proto__" key as plain data instead of changing the prototype.
      Object.defineProperty(result, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
      keys.push(key);
      children.push(this.tree);
      this.skipWhitespace();
      const next = this.text[this.index];
      if (next === ",") {
        this.index++;
      } else if (next === "}") {
        this.index++;
        this.tree = { offset, keys, children };
        return result;
      } else {
        this.fail(`Expected "," or "}" in the object, found ${this.describeCurrent()}`);
      }
    }
  }

  private parseArray(depth: number, offset: number): JsonValue {
    this.checkDepth(depth);
    this.index++;
    const result: JsonValue[] = [];
    const children: PositionTree[] = [];
    this.skipWhitespace();
    if (this.text[this.index] === "]") {
      this.index++;
      this.tree = offset;
      return result;
    }
    for (;;) {
      this.skipWhitespace();
      result.push(this.parseValue(depth));
      children.push(this.tree);
      this.skipWhitespace();
      const next = this.text[this.index];
      if (next === ",") {
        this.index++;
      } else if (next === "]") {
        this.index++;
        this.tree = { offset, children };
        return result;
      } else {
        this.fail(`Expected "," or "]" in the array, found ${this.describeCurrent()}`);
      }
    }
  }

  private parseString(): string {
    const start = this.position();
    this.index++;
    let result = "";
    let chunkStart = this.index;
    for (;;) {
      if (this.index >= this.text.length) this.fail("This string is never closed", start);
      const code = this.text.charCodeAt(this.index);
      if (code === 0x22) {
        result += this.text.slice(chunkStart, this.index);
        this.index++;
        return result;
      }
      if (code < 0x20) {
        this.fail("Control characters such as line breaks must be escaped inside strings");
      }
      if (code === 0x5c) {
        result += this.text.slice(chunkStart, this.index);
        result += this.parseEscape();
        chunkStart = this.index;
      } else {
        this.index++;
      }
    }
  }

  private parseEscape(): string {
    const escapeStart = this.position();
    const char = this.text[this.index + 1];
    if (char === "u") {
      const hex = this.text.slice(this.index + 2, this.index + 6);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
        this.fail("Expected four hexadecimal digits after \\u", escapeStart);
      }
      this.index += 6;
      return String.fromCharCode(Number.parseInt(hex, 16));
    }
    const escaped = char === undefined ? undefined : ESCAPES[char];
    if (escaped === undefined) this.fail("Unknown escape sequence in string", escapeStart);
    this.index += 2;
    return escaped;
  }

  private parseLiteral<T extends JsonValue>(word: string, value: T): T {
    if (!this.text.startsWith(word, this.index)) this.failUnexpected();
    this.index += word.length;
    return value;
  }

  private parseNumber(): number {
    NUMBER.lastIndex = this.index;
    const match = NUMBER.exec(this.text);
    if (match === null) this.failUnexpected();
    const value = Number(match[0]);
    if (!Number.isFinite(value)) this.fail("This number is too large");
    this.index += match[0].length;
    return value;
  }

  private failUnexpected(): never {
    this.fail(`Expected a JSON value, found ${this.describeCurrent()}`);
  }
}
