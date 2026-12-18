/**
 * Reads the size of a PNG, JPEG or WebP image from the first bytes of its file, without
 * decoding it (docs/adr/0061).
 */

/** How many bytes of an image file `readImageSize` may need: JPEG can put its size late. */
export const IMAGE_HEADER_BYTES = 65_536;

/** An image's size, in pixels. */
export interface ImageSize {
  readonly width: number;
  readonly height: number;
}

/** The size the header gives, or undefined when it is not a PNG, JPEG or WebP header. */
export function readImageSize(bytes: Uint8Array): ImageSize | undefined {
  const size = pngSize(bytes) ?? jpegSize(bytes) ?? webpSize(bytes);
  return size !== undefined && size.width > 0 && size.height > 0 ? size : undefined;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function pngSize(bytes: Uint8Array): ImageSize | undefined {
  if (bytes.length < 24 || !PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) {
    return undefined;
  }
  if (ascii(bytes, 12, 4) !== "IHDR") return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function jpegSize(bytes: Uint8Array): ImageSize | undefined {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) return undefined;
    const marker = bytes[offset + 1] as number;
    // Fill bytes, and markers that stand alone, without a length.
    if (marker === 0xff) {
      offset++;
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      offset += 2;
      continue;
    }
    const length = ((bytes[offset + 2] as number) << 8) | (bytes[offset + 3] as number);
    // Start of frame: every 0xC0 to 0xCF marker but DHT, JPG and DAC.
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      if (offset + 9 > bytes.length) return undefined;
      return {
        height: ((bytes[offset + 5] as number) << 8) | (bytes[offset + 6] as number),
        width: ((bytes[offset + 7] as number) << 8) | (bytes[offset + 8] as number),
      };
    }
    if (length < 2) return undefined;
    offset += 2 + length;
  }
  return undefined;
}

function webpSize(bytes: Uint8Array): ImageSize | undefined {
  if (bytes.length < 30 || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP") {
    return undefined;
  }
  const byte = (index: number): number => bytes[index] as number;
  switch (ascii(bytes, 12, 4)) {
    case "VP8 ":
      if (byte(23) !== 0x9d || byte(24) !== 0x01 || byte(25) !== 0x2a) return undefined;
      return {
        width: (byte(26) | (byte(27) << 8)) & 0x3fff,
        height: (byte(28) | (byte(29) << 8)) & 0x3fff,
      };
    case "VP8L":
      if (byte(20) !== 0x2f) return undefined;
      return {
        width: 1 + (((byte(22) & 0x3f) << 8) | byte(21)),
        height: 1 + (((byte(24) & 0x0f) << 10) | (byte(23) << 2) | ((byte(22) & 0xc0) >> 6)),
      };
    case "VP8X":
      return {
        width: 1 + (byte(24) | (byte(25) << 8) | (byte(26) << 16)),
        height: 1 + (byte(27) | (byte(28) << 8) | (byte(29) << 16)),
      };
    default:
      return undefined;
  }
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}
