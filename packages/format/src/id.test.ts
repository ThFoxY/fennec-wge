import { describe, expect, it } from "vitest";
import { createId, ID_ALPHABET, ID_LENGTH, isId, type RandomBytes } from "./id.ts";

/** A random source that returns the given bytes in a loop. */
function sequence(values: readonly number[]): RandomBytes {
  let next = 0;
  return (bytes) => {
    for (let index = 0; index < bytes.length; index++) {
      bytes[index] = values[next % values.length] ?? 0;
      next++;
    }
  };
}

describe("createId", () => {
  it("creates 12 characters from 0-9a-z", () => {
    const id = createId();
    expect(id).toHaveLength(ID_LENGTH);
    expect(isId(id)).toBe(true);
  });

  it("creates different IDs on each call", () => {
    const ids = new Set(Array.from({ length: 1000 }, () => createId()));
    expect(ids.size).toBe(1000);
  });

  it("maps bytes to characters, so tests can get repeatable IDs", () => {
    expect(createId(sequence([0, 1, 10, 35, 36, 71]))).toBe("01az0z01az0z");
  });

  it("skips bytes that would bias the distribution", () => {
    expect(createId(sequence([252, 255, 5]))).toBe("555555555555");
  });

  it("asks for more bytes when too many were skipped", () => {
    let calls = 0;
    const id = createId((bytes) => {
      calls++;
      bytes.fill(calls === 1 ? 255 : 1);
    });
    expect(id).toBe("111111111111");
    expect(calls).toBe(2);
  });

  it("uses every character of the alphabet", () => {
    const byteValues = Array.from({ length: 36 }, (_, index) => index);
    const characters = new Set(
      [
        createId(sequence(byteValues)),
        createId(sequence(byteValues.slice(12))),
        createId(sequence(byteValues.slice(24))),
      ].join(""),
    );
    expect([...characters].sort().join("")).toBe(ID_ALPHABET);
  });
});

describe("isId", () => {
  it.each(["k3f9x0q2m7ab", "000000000000", "zzzzzzzzzzzz"])("accepts %s", (value) => {
    expect(isId(value)).toBe(true);
  });

  it.each([
    "",
    "k3f9x0q2m7a",
    "k3f9x0q2m7abc",
    "K3F9X0Q2M7AB",
    "k3f9-0q2m7ab",
    " k3f9x0q2m7a",
    12,
    null,
  ])("rejects %j", (value) => {
    expect(isId(value)).toBe(false);
  });
});
