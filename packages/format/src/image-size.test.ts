import { readFileSync } from "node:fs";
import { fixtureProjectPath } from "@fennec-wge/test-utils";
import { describe, expect, it } from "vitest";
import { readImageSize } from "./image-size.ts";

const bytes = (...parts: (number | string)[]): Uint8Array =>
  new Uint8Array(
    parts.flatMap((part) =>
      typeof part === "string" ? [...part].map((character) => character.charCodeAt(0)) : [part],
    ),
  );

/** A RIFF WebP header with this chunk; the RIFF size is not read. */
const webp = (chunk: string, ...body: number[]): Uint8Array =>
  bytes("RIFF", 0, 0, 0, 0, "WEBP", chunk, 0, 0, 0, 0, ...body, ...new Array(16).fill(0));

describe("readImageSize", () => {
  it("reads a real PNG of the sample project", () => {
    const path = `${fixtureProjectPath("sample")}/assets/sprites/fennec.png`;
    expect(readImageSize(new Uint8Array(readFileSync(path)))).toEqual({ width: 96, height: 16 });
  });

  it("reads a JPEG's frame header, after other segments and fill bytes", () => {
    const jpeg = bytes(
      0xff,
      0xd8,
      // An APP0 segment of 4 bytes, a fill byte, a restart marker, then the frame.
      0xff,
      0xe0,
      0,
      4,
      0,
      0,
      0xff,
      0xff,
      0xd0,
      0xff,
      0xc4,
      0,
      2,
      0xff,
      0xc2,
      0,
      11,
      8,
      0x01,
      0x2c,
      0x02,
      0x58,
    );
    expect(readImageSize(jpeg)).toEqual({ width: 600, height: 300 });
  });

  it("reads lossy, lossless and extended WebP headers", () => {
    // VP8: width 400 and height 200, little-endian, after the start code.
    const lossy = webp("VP8 ", 0, 0, 0, 0x9d, 0x01, 0x2a, 0x90, 0x01, 0xc8, 0x00);
    expect(readImageSize(lossy)).toEqual({ width: 400, height: 200 });
    // VP8L: 14 bits of width − 1 (99), then 14 bits of height − 1 (49).
    const bits = 99 | (49 << 14);
    const lossless = webp(
      "VP8L",
      0x2f,
      bits & 0xff,
      (bits >> 8) & 0xff,
      (bits >> 16) & 0xff,
      (bits >> 24) & 0xff,
    );
    expect(readImageSize(lossless)).toEqual({ width: 100, height: 50 });
    // VP8X: flags, then 24 bits of width − 1 (69 999) and height − 1 (2).
    const extended = webp("VP8X", 0, 0, 0, 0, 0x6f, 0x11, 0x01, 2, 0, 0);
    expect(readImageSize(extended)).toEqual({ width: 70_000, height: 3 });
  });

  it.each([
    ["nothing", bytes()],
    ["a GIF", bytes("GIF89a", 1, 0, 1, 0, ...new Array(20).fill(0))],
    ["a cut PNG", bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a, 0, 0)],
    [
      "a PNG of width 0",
      bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, "IHDR", 0, 0, 0, 0, 0, 0, 0, 1),
    ],
    ["a JPEG cut before its frame", bytes(0xff, 0xd8, 0xff, 0xe0, 0, 200)],
    ["a JPEG with a bad segment length", bytes(0xff, 0xd8, 0xff, 0xe0, 0, 1, 0, 0)],
    ["a JPEG with no marker", bytes(0xff, 0xd8, 0x00, 0x00, 0, 0)],
    ["a WebP of another kind", webp("ALPH")],
    ["a VP8 chunk without its start code", webp("VP8 ", 0, 0, 0, 0, 0, 0)],
    ["a VP8L chunk without its signature", webp("VP8L", 0)],
  ])("gives no size for %s", (_name, header) => {
    expect(readImageSize(header)).toBeUndefined();
  });
});
