import { describe, expect, it } from "vitest";
import { encodeCanonical, hashValue } from "./canonical-encoding.ts";

function bytes(...values: number[]): Uint8Array {
  return Uint8Array.from(values);
}

describe("encodeCanonical", () => {
  it("writes each kind of value with its tag", () => {
    expect(encodeCanonical(null)).toEqual(bytes(0));
    expect(encodeCanonical(false)).toEqual(bytes(1));
    expect(encodeCanonical(true)).toEqual(bytes(2));
    expect(encodeCanonical(1)).toEqual(bytes(3, 0x3f, 0xf0, 0, 0, 0, 0, 0, 0));
    expect(encodeCanonical("é")).toEqual(bytes(4, 0, 0, 0, 2, 0xc3, 0xa9));
    expect(encodeCanonical([true])).toEqual(bytes(5, 0, 0, 0, 1, 2));
    expect(encodeCanonical({ a: null })).toEqual(bytes(6, 0, 0, 0, 1, 0, 0, 0, 1, 0x61, 0));
  });

  it("writes strings as UTF-8, and a lone surrogate as its own 3 bytes", () => {
    expect(encodeCanonical("\u{1f98a}").subarray(5)).toEqual(bytes(0xf0, 0x9f, 0xa6, 0x8a));
    expect(encodeCanonical("ࠀ").subarray(5)).toEqual(bytes(0xe0, 0xa0, 0x80));
    expect(encodeCanonical("\ud800a").subarray(5)).toEqual(bytes(0xed, 0xa0, 0x80, 0x61));
    expect(encodeCanonical("\udc00").subarray(5)).toEqual(bytes(0xed, 0xb0, 0x80));
    expect(hashValue("\ud800")).not.toBe(hashValue("\ufffd"));
  });

  it("ignores the order in which object keys were added", () => {
    expect(encodeCanonical({ b: 1, a: { d: 2, c: 3 } })).toEqual(
      encodeCanonical({ a: { c: 3, d: 2 }, b: 1 }),
    );
  });

  it("accepts objects without a prototype", () => {
    const record = Object.assign(Object.create(null) as object, { a: 1 });
    expect(encodeCanonical(record)).toEqual(encodeCanonical({ a: 1 }));
  });

  it("writes every NaN the same way, and keeps -0 apart from 0", () => {
    const otherNaN = new Float64Array(new Uint32Array([1, 0x7ff00000]).buffer)[0];
    expect(Number.isNaN(otherNaN)).toBe(true);
    expect(encodeCanonical(otherNaN)).toEqual(bytes(3, 0x7f, 0xf8, 0, 0, 0, 0, 0, 0));
    expect(encodeCanonical(-0)).not.toEqual(encodeCanonical(0));
  });

  it("tells apart values that print the same", () => {
    const encodings = [1, "1", [1], { 1: 1 }, true, null, [], {}, "", [[]]].map((value) =>
      encodeCanonical(value).join(","),
    );
    expect(new Set(encodings).size).toBe(encodings.length);
    expect(encodeCanonical(["ab", "c"])).not.toEqual(encodeCanonical(["a", "bc"]));
  });

  it("grows its buffer for large values", () => {
    const large = Array.from({ length: 10_000 }, (_, index) => ({ index, name: `n${index}` }));
    expect(encodeCanonical(large).length).toBeGreaterThan(10_000 * 20);
  });

  it.each([
    [{ a: undefined }, "Cannot hash the value.a: it is undefined, not plain data"],
    [[() => 1], "Cannot hash the value[0]: it is a function, not plain data"],
    [{ a: 1n }, "Cannot hash the value.a: it is a bigint, not plain data"],
    [{ a: new Map() }, "Cannot hash the value.a: it is a Map, not a plain object"],
    [[new (class Point {})()], "Cannot hash the value[0]: it is a Point, not a plain object"],
    [
      [Object.create({}) as object],
      "Cannot hash the value[0]: it is an Object, not a plain object",
    ],
    [new Array(1), "Cannot hash the value[0]: it is undefined, not plain data"],
  ])("refuses %o", (value, message) => {
    expect(() => encodeCanonical(value)).toThrow(new TypeError(message));
  });

  it("refuses getters, setters and symbol keys", () => {
    let reads = 0;
    const getter = Object.defineProperty({}, "x", { enumerable: true, get: () => ++reads });
    expect(() => encodeCanonical({ a: getter })).toThrow(
      "Cannot hash the value.a.x: it is a getter or setter, not plain data",
    );
    expect(reads).toBe(0);
    const setter = Object.defineProperty({}, "x", { enumerable: true, set: () => {} });
    expect(() => encodeCanonical(setter)).toThrow("it is a getter or setter");
    expect(() => encodeCanonical({ [Symbol("s")]: 1 })).toThrow(
      "Cannot hash the value: it has a symbol key, which is not plain data",
    );
  });

  it("refuses an object that contains itself, but accepts one shared twice", () => {
    const loop: Record<string, unknown> = {};
    loop["self"] = { back: loop };
    expect(() => encodeCanonical(loop, "state")).toThrow(
      "Cannot hash state.self.back: it contains itself",
    );
    const shared = { x: 1 };
    expect(() => encodeCanonical([shared, shared])).not.toThrow();
  });
});

describe("hashValue", () => {
  it("gives 64 hexadecimal digits, the same for equal values", () => {
    expect(hashValue({ a: [1, 2] })).toMatch(/^[0-9a-f]{64}$/);
    expect(hashValue({ a: [1, 2] })).toBe(hashValue({ a: [1, 2] }));
    expect(hashValue({ a: [1, 2] })).not.toBe(hashValue({ a: [2, 1] }));
  });

  it("names the value in its errors", () => {
    expect(() => hashValue({ a: undefined })).toThrow("Cannot hash the state.a");
  });
});
