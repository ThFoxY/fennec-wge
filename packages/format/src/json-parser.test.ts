import { describe, expect, it } from "vitest";
import {
  JsonParseError,
  MAX_JSON_DEPTH,
  MAX_JSON_LENGTH,
  MAX_JSON_LINES,
  parseJson,
  parseJsonLines,
} from "./json-parser.ts";

/** Parses and returns the error, failing the test if parsing succeeds. */
function parseError(text: string): JsonParseError {
  try {
    parseJson(text);
  } catch (error) {
    if (error instanceof JsonParseError) return error;
    throw error;
  }
  throw new Error("Expected a JsonParseError");
}

describe("parseJson", () => {
  it("parses every kind of value like JSON.parse", () => {
    const text =
      '{"a": [1, -2.5, 3e2, 0, -0.5e-1], "b": {"c": null, "d": true, "e": false}, "f": "x"}';
    expect(parseJson(text).value).toEqual(JSON.parse(text));
  });

  it("decodes string escapes", () => {
    const text = String.raw`"a\"b\\c\/d\b\f\n\r\té🦊"`;
    expect(parseJson(text).value).toBe(JSON.parse(text));
  });

  it("records the start position of every value by JSON Pointer", () => {
    const { positions } = parseJson('{\n  "a": [\n    1,\n    {"b~/": 2}\n  ]\n}\n');
    expect(positions.get("")).toEqual({ line: 1, column: 1 });
    expect(positions.get("/a")).toEqual({ line: 2, column: 8 });
    expect(positions.get("/a/0")).toEqual({ line: 3, column: 5 });
    expect(positions.get("/a/1/b~0~1")).toEqual({ line: 4, column: 13 });
  });

  it("gives no position for a value that does not exist", () => {
    const { positions } = parseJson('{"a": [1], "b": {"c": 2}}');
    expect(positions.get("/x")).toBeUndefined();
    expect(positions.get("/a/1")).toBeUndefined();
    expect(positions.get("/b/c/d")).toBeUndefined();
    expect(positions.get("not-a-pointer")).toBeUndefined();
  });

  it("finds the position of a later key even when an earlier key has the same prefix", () => {
    const { positions } = parseJson('{"ab": {"c": 1}, "a": {"c": 2}}');
    expect(positions.get("/a/c")).toEqual({ line: 1, column: 29 });
    // Asking again gives the same answer, from the cache.
    expect(positions.get("/a/c")).toEqual({ line: 1, column: 29 });
  });

  it("keeps memory small for long keys, since positions are found on demand", () => {
    // A position per prefix would cost quadratic memory for keys like this one.
    const key = "k".repeat(100_000);
    const { value, positions } = parseJson(`{"${key}": {"${key}": 1}}`);
    expect(Object.keys(value as object)).toHaveLength(1);
    expect(positions.get(`/${key}/${key}`)).toEqual({ line: 1, column: 200_011 });
  });

  it("rejects a JSON Lines file with more than MAX_JSON_LINES records", () => {
    expect(parseJsonLines("0\n".repeat(MAX_JSON_LINES))).toHaveLength(MAX_JSON_LINES);
    expect(() => parseJsonLines("0\n".repeat(MAX_JSON_LINES + 1))).toThrow(
      new RegExp(`more than ${MAX_JSON_LINES} records`),
    );
  });

  it("rejects a text longer than MAX_JSON_LENGTH", () => {
    const error = parseError(" ".repeat(MAX_JSON_LENGTH + 1));
    expect(error.code).toBe("json-syntax");
    expect(error.message).toMatch(/too large/);
    expect(() => parseJsonLines(" ".repeat(MAX_JSON_LENGTH + 1))).toThrow(/too large/);
  });

  it("accepts CRLF line endings and a byte order mark", () => {
    const parsed = parseJson('\uFEFF{\r\n  "a": 1\r\n}\r\n');
    expect(parsed.value).toEqual({ a: 1 });
    expect(parsed.positions.get("/a")).toEqual({ line: 2, column: 8 });
  });

  it("keeps a __proto__ key as data", () => {
    const value = parseJson('{"__proto__": {"polluted": true}}').value as object;
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
    expect(Object.keys(value)).toEqual(["__proto__"]);
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });

  it("parses empty objects and arrays", () => {
    expect(parseJson(" { } ").value).toEqual({});
    expect(parseJson("[ ]").value).toEqual([]);
  });

  it("rejects duplicated keys and points at the second one", () => {
    const error = parseError('{\n  "a": 1,\n  "a": 2\n}');
    expect(error.code).toBe("duplicate-key");
    expect(error.message).toContain('"a"');
    expect([error.line, error.column]).toEqual([3, 3]);
  });

  it.each([
    ["", 1, 1, /empty/],
    ["   \n  ", 2, 3, /empty/],
    ["{", 1, 2, /key in double quotes, found end of file/],
    ['{"a" 1}', 1, 6, /Expected ":"/],
    ['{"a": 1 "b": 2}', 1, 9, /Expected "," or "}" in the object, found character '"'$/],
    ['{"a": 1,}', 1, 9, /key in double quotes/],
    ["[1 2]", 1, 4, /Expected "," or "]"/],
    ["[1,]", 1, 4, /Expected a JSON value/],
    ["{a: 1}", 1, 2, /key in double quotes/],
    ["'a'", 1, 1, /Expected a JSON value/],
    ["tru", 1, 1, /Expected a JSON value/],
    ["01", 1, 2, /after the JSON value/],
    ["1.", 1, 2, /after the JSON value/],
    ["+1", 1, 1, /Expected a JSON value/],
    ["NaN", 1, 1, /Expected a JSON value/],
    ["1e999", 1, 1, /too large/],
    ['"abc', 1, 1, /never closed/],
    ['"a\nb"', 1, 3, /must be escaped/],
    ['"\\x"', 1, 2, /Unknown escape/],
    ['"\\', 1, 2, /Unknown escape/],
    ['"\\u12G4"', 1, 2, /four hexadecimal digits/],
    ["{}\n{}", 2, 1, /after the JSON value/],
    ["// comment\n{}", 1, 1, /Expected a JSON value/],
  ])("reports a syntax error in %j at line %i, column %i", (text, line, column, message) => {
    const error = parseError(text);
    expect(error.code).toBe("json-syntax");
    expect(error.message).toMatch(message);
    expect([error.line, error.column]).toEqual([line, column]);
  });

  it(`refuses values nested more than ${MAX_JSON_DEPTH} levels deep`, () => {
    expect(parseJson("[".repeat(MAX_JSON_DEPTH) + "]".repeat(MAX_JSON_DEPTH)).value).toBeDefined();
    const error = parseError("[".repeat(MAX_JSON_DEPTH + 1) + "]".repeat(MAX_JSON_DEPTH + 1));
    expect(error.message).toMatch(/nested/);
    expect(parseError(`${'{"a":'.repeat(MAX_JSON_DEPTH + 1)}1`).message).toMatch(/nested/);
  });
});

describe("parseJsonLines", () => {
  it("parses one record per line with its line number", () => {
    const records = parseJsonLines('{"id":"a"}\n\n  \r\n{"id":"b",\t"x":1}\r\n');
    expect(records.map((record) => [record.line, record.value])).toEqual([
      [1, { id: "a" }],
      [4, { id: "b", x: 1 }],
    ]);
    expect(records[1]?.positions.get("/x")).toEqual({ line: 4, column: 16 });
  });

  it("gives no records for an empty file", () => {
    expect(parseJsonLines("")).toEqual([]);
  });

  it("skips a byte order mark on the first line", () => {
    expect(parseJsonLines('\uFEFF{"a":1}\n')[0]?.value).toEqual({ a: 1 });
  });

  it("reports errors at their line in the file", () => {
    try {
      parseJsonLines('{"id":"a"}\n{"id":"b",}\n');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(JsonParseError);
      expect([(error as JsonParseError).line, (error as JsonParseError).column]).toEqual([2, 11]);
    }
  });

  it("rejects a record split over two lines", () => {
    expect(() => parseJsonLines('{"id":\n"a"}\n')).toThrow(JsonParseError);
  });
});
