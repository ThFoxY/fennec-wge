/**
 * Stable entity IDs (docs/adr/0037): 12 characters from 0-9a-z, uniformly random.
 */

/** Characters an ID is made of. */
export const ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/** Number of characters in an ID. */
export const ID_LENGTH = 12;

/** Matches a valid ID. */
export const ID_PATTERN = /^[0-9a-z]{12}$/;

/** Fills a byte array with random values, like `crypto.getRandomValues`. */
export type RandomBytes = (bytes: Uint8Array) => void;

/** Largest multiple of 36 that fits in a byte: bytes at or above it are redrawn, to avoid bias. */
const UNBIASED_LIMIT = 256 - (256 % ID_ALPHABET.length);

/** The Web Crypto API, present in Node.js and in browsers. */
interface WebCrypto {
  getRandomValues(bytes: Uint8Array): Uint8Array;
}

const defaultRandomBytes: RandomBytes = (bytes) => {
  (globalThis as unknown as { crypto: WebCrypto }).crypto.getRandomValues(bytes);
};

/**
 * Creates a new random ID. Pass `randomBytes` only in tests, to get repeatable IDs.
 */
export function createId(randomBytes: RandomBytes = defaultRandomBytes): string {
  let id = "";
  const bytes = new Uint8Array(ID_LENGTH * 2);
  while (id.length < ID_LENGTH) {
    randomBytes(bytes);
    for (const byte of bytes) {
      if (byte >= UNBIASED_LIMIT) continue;
      id += ID_ALPHABET[byte % ID_ALPHABET.length];
      if (id.length === ID_LENGTH) break;
    }
  }
  return id;
}

/** Tells whether a value is a valid ID. */
export function isId(value: unknown): value is string {
  return typeof value === "string" && ID_PATTERN.test(value);
}
