/**
 * Canonical binary encoding of plain data, and the hash built on it (docs/adr/0043). Equal
 * data gives equal bytes, whatever the order in which object keys were added.
 */
import { sha256Hex } from "./sha256.ts";

/** Data that game state may hold: what can be hashed, saved and replayed. */
export type PlainValue =
  | null
  | boolean
  | number
  | string
  | readonly PlainValue[]
  | { readonly [key: string]: PlainValue };

const TAG_NULL = 0;
const TAG_FALSE = 1;
const TAG_TRUE = 2;
const TAG_NUMBER = 3;
const TAG_STRING = 4;
const TAG_ARRAY = 5;
const TAG_OBJECT = 6;

/** Hashes plain data: SHA-256 of its canonical encoding, as 64 hexadecimal digits. */
export function hashValue(value: unknown, name = "the state"): string {
  return sha256Hex(encodeCanonical(value, name));
}

/**
 * Encodes plain data as bytes, each value with a type tag. Numbers keep their exact 64 bits,
 * except that every NaN is written the same way. Object keys are sorted. Throws a TypeError
 * naming where the value is when it is not plain data: `undefined`, a function, a class
 * instance, or an object that contains itself. `name` names the value in that message.
 */
export function encodeCanonical(value: unknown, name = "the value"): Uint8Array {
  const writer = new ByteWriter();
  writeValue(writer, value, name, new Set());
  return writer.finish();
}

function writeValue(writer: ByteWriter, value: unknown, path: string, parents: Set<object>): void {
  if (value === null) {
    writer.byte(TAG_NULL);
    return;
  }
  switch (typeof value) {
    case "boolean":
      writer.byte(value ? TAG_TRUE : TAG_FALSE);
      return;
    case "number":
      writer.byte(TAG_NUMBER);
      writer.float64(value);
      return;
    case "string":
      writer.byte(TAG_STRING);
      writer.string(value);
      return;
    case "object":
      break;
    default:
      throw new TypeError(`Cannot hash ${path}: it is ${describe(value)}, not plain data`);
  }
  if (parents.has(value)) throw new TypeError(`Cannot hash ${path}: it contains itself`);
  parents.add(value);
  if (Array.isArray(value)) {
    writer.byte(TAG_ARRAY);
    writer.uint32(value.length);
    for (let index = 0; index < value.length; index++) {
      writeValue(writer, value[index], `${path}[${index}]`, parents);
    }
  } else {
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError(`Cannot hash ${path}: it is ${describe(value)}, not a plain object`);
    }
    const record = value as Record<string, unknown>;
    if (Object.getOwnPropertySymbols(record).length > 0) {
      throw new TypeError(`Cannot hash ${path}: it has a symbol key, which is not plain data`);
    }
    // Default sort order compares UTF-16 code units, the order the project format uses.
    const keys = Object.keys(record).sort();
    writer.byte(TAG_OBJECT);
    writer.uint32(keys.length);
    for (const key of keys) {
      // Reading a getter runs code, which could change the state being hashed.
      const descriptor = Object.getOwnPropertyDescriptor(record, key);
      if (descriptor?.get !== undefined || descriptor?.set !== undefined) {
        throw new TypeError(`Cannot hash ${path}.${key}: it is a getter or setter, not plain data`);
      }
      writer.string(key);
      writeValue(writer, record[key], `${path}.${key}`, parents);
    }
  }
  parents.delete(value);
}

function describe(value: unknown): string {
  if (value === undefined) return "undefined";
  if (typeof value === "function") return "a function";
  if (typeof value === "object" && value !== null) {
    const name = (value as { constructor?: { name?: unknown } }).constructor?.name;
    return typeof name === "string" && name !== "" ? withArticle(name) : "an object";
  }
  return withArticle(typeof value);
}

function withArticle(noun: string): string {
  return `${/^[aeiou]/i.test(noun) ? "an" : "a"} ${noun}`;
}

/** A growable byte buffer. */
class ByteWriter {
  private bytes = new Uint8Array(256);
  private view = new DataView(this.bytes.buffer);
  private length = 0;

  byte(value: number): void {
    this.reserve(1);
    this.bytes[this.length++] = value;
  }

  uint32(value: number): void {
    this.reserve(4);
    this.view.setUint32(this.length, value);
    this.length += 4;
  }

  float64(value: number): void {
    this.reserve(8);
    if (Number.isNaN(value)) {
      // NaN can carry different bits from one engine to another: always write the usual one.
      this.view.setUint32(this.length, 0x7ff8_0000);
      this.view.setUint32(this.length + 4, 0);
    } else {
      this.view.setFloat64(this.length, value);
    }
    this.length += 8;
  }

  /**
   * Writes a string as its byte length, then its UTF-8 bytes. A lone surrogate, which
   * UTF-8 cannot hold, gets the same 3-byte form as other characters (WTF-8), so it
   * hashes differently from any other string.
   */
  string(value: string): void {
    const start = this.length;
    this.uint32(0);
    for (let index = 0; index < value.length; index++) {
      let code = value.charCodeAt(index);
      const next = value.charCodeAt(index + 1);
      if (code >= 0xd800 && code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        index++;
      }
      if (code < 0x80) {
        this.byte(code);
      } else if (code < 0x800) {
        this.byte(0xc0 | (code >> 6));
        this.byte(0x80 | (code & 0x3f));
      } else if (code < 0x10000) {
        this.byte(0xe0 | (code >> 12));
        this.byte(0x80 | ((code >> 6) & 0x3f));
        this.byte(0x80 | (code & 0x3f));
      } else {
        this.byte(0xf0 | (code >> 18));
        this.byte(0x80 | ((code >> 12) & 0x3f));
        this.byte(0x80 | ((code >> 6) & 0x3f));
        this.byte(0x80 | (code & 0x3f));
      }
    }
    this.view.setUint32(start, this.length - start - 4);
  }

  finish(): Uint8Array {
    return this.bytes.slice(0, this.length);
  }

  private reserve(count: number): void {
    if (this.length + count <= this.bytes.length) return;
    let size = this.bytes.length * 2;
    while (size < this.length + count) size *= 2;
    const bytes = new Uint8Array(size);
    bytes.set(this.bytes.subarray(0, this.length));
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer);
  }
}
