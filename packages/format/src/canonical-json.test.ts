import { describe, expect, it } from "vitest";
import {
  CanonicalJsonError,
  escapePointer,
  toCanonicalJson,
  toCanonicalJsonLine,
  toCanonicalJsonLines,
} from "./canonical-json.ts";

describe("toCanonicalJson", () => {
  it("sorts keys at every depth and indents with two spaces", () => {
    const text = toCanonicalJson({ b: 1, a: { d: [1, { z: true, y: null }], c: "x" } });
    expect(text).toBe(
      [
        "{",
        '  "a": {',
        '    "c": "x",',
        '    "d": [',
        "      1,",
        "      {",
        '        "y": null,',
        '        "z": true',
        "      }",
        "    ]",
        "  },",
        '  "b": 1',
        "}",
        "",
      ].join("\n"),
    );
  });

  it("ends with exactly one LF and never writes CR", () => {
    const text = toCanonicalJson({ name: "a\r\nb" });
    expect(text.endsWith("}\n")).toBe(true);
    expect(text).not.toMatch(/\r/);
    expect(text).toContain('"a\\r\\nb"');
  });

  it("gives the same bytes whatever the key insertion order", () => {
    expect(toCanonicalJson({ x: 1, y: 2 })).toBe(toCanonicalJson({ y: 2, x: 1 }));
  });

  it("sorts keys by UTF-16 code unit, not by locale", () => {
    expect(toCanonicalJsonLine({ b: 0, B: 0, é: 0, a: 0, _: 0 })).toBe(
      '{"B":0,"_":0,"a":0,"b":0,"é":0}',
    );
  });

  it("keeps array order", () => {
    expect(toCanonicalJsonLine([3, 1, 2])).toBe("[3,1,2]");
  });

  it("writes empty objects and arrays on one line", () => {
    expect(toCanonicalJson({ list: [], map: {} })).toBe('{\n  "list": [],\n  "map": {}\n}\n');
    expect(toCanonicalJson({})).toBe("{}\n");
    expect(toCanonicalJson([])).toBe("[]\n");
  });

  it("writes canonical numbers", () => {
    expect(toCanonicalJsonLine([1.0, -0, 0.1, 1e21, 1e-7, -12.5, 2 ** 53])).toBe(
      "[1,0,0.1,1e+21,1e-7,-12.5,9007199254740992]",
    );
  });

  it("keeps non-ASCII text and escapes control characters", () => {
    expect(toCanonicalJsonLine("Fennec 🦊 été\t\u0001")).toBe('"Fennec 🦊 été\\t\\u0001"');
  });

  it("writes scalars at the root", () => {
    expect(toCanonicalJson(null)).toBe("null\n");
    expect(toCanonicalJson(false)).toBe("false\n");
    expect(toCanonicalJson("x")).toBe('"x"\n');
  });

  it("accepts objects without a prototype", () => {
    const value = Object.create(null) as Record<string, unknown>;
    value["a"] = 1;
    expect(toCanonicalJsonLine(value)).toBe('{"a":1}');
  });

  it.each([
    [{ a: Number.NaN }, "/a"],
    [{ a: [Number.POSITIVE_INFINITY] }, "/a/0"],
    [{ a: undefined }, "/a"],
    [{ "a/b": { "c~d": 1n } }, "/a~1b/c~0d"],
    [{ a: () => 1 }, "/a"],
    [{ a: new Date(0) }, "/a"],
    [{ a: new Map() }, "/a"],
  ])("rejects a value JSON cannot represent: %o", (value, pointer) => {
    expect(() => toCanonicalJson(value)).toThrow(CanonicalJsonError);
    try {
      toCanonicalJson(value);
    } catch (error) {
      expect((error as CanonicalJsonError).pointer).toBe(pointer);
      expect((error as Error).message).toContain(pointer);
    }
  });

  it("rejects arrays with holes", () => {
    const list = [1, 2, 3];
    delete list[1];
    expect(() => toCanonicalJsonLine({ list })).toThrow(/holes \(at \/list\/1\)/);
  });

  it("rejects a value that contains itself instead of overflowing the stack", () => {
    const items: unknown[] = [];
    const loop = { items };
    items.push(loop);
    expect(() => toCanonicalJson(loop)).toThrow(/contains itself \(at \/items\/0\)/);
  });

  it("writes the same object twice when it is not a cycle", () => {
    const shared = { x: 1 };
    expect(toCanonicalJsonLine({ a: shared, b: shared })).toBe('{"a":{"x":1},"b":{"x":1}}');
  });

  it("names the root in errors about the root value", () => {
    expect(() => toCanonicalJson(Symbol("x"))).toThrow(/at the root/);
  });
});

describe("toCanonicalJsonLine", () => {
  it("writes compact output with sorted keys", () => {
    expect(toCanonicalJsonLine({ y: 2, x: [1, { b: 1, a: 2 }] })).toBe(
      '{"x":[1,{"a":2,"b":1}],"y":2}',
    );
  });
});

describe("toCanonicalJsonLines", () => {
  it("writes one record per line, each ending with LF", () => {
    expect(toCanonicalJsonLines([{ id: "b" }, { id: "a", x: 1 }])).toBe(
      '{"id":"b"}\n{"id":"a","x":1}\n',
    );
  });

  it("gives an empty string for no records", () => {
    expect(toCanonicalJsonLines([])).toBe("");
  });

  it("points errors at the record index", () => {
    expect(() => toCanonicalJsonLines([{}, { x: Number.NaN }])).toThrow(/\/1\/x/);
  });
});

describe("escapePointer", () => {
  it("escapes ~ and / as in RFC 6901", () => {
    expect(escapePointer("a~b/c")).toBe("a~0b~1c");
  });
});
