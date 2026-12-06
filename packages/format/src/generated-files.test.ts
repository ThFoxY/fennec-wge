import { describe, expect, it } from "vitest";
import {
  BLOCK_END,
  BLOCK_START,
  GENERATED_BLOCKS,
  GENERATED_FILES,
  updateGeneratedBlock,
} from "./generated-files.ts";

const block = (file: ".gitignore" | ".gitattributes"): string =>
  [BLOCK_START, ...GENERATED_BLOCKS[file], BLOCK_END].join("\n");

describe("updateGeneratedBlock", () => {
  it("creates the file with only the block", () => {
    expect(updateGeneratedBlock(".gitignore", undefined)).toBe(`${block(".gitignore")}\n`);
    expect(updateGeneratedBlock(".gitignore", "")).toBe(`${block(".gitignore")}\n`);
  });

  it("appends the block after the user's lines", () => {
    expect(updateGeneratedBlock(".gitignore", "node_modules/\n*.log")).toBe(
      `node_modules/\n*.log\n\n${block(".gitignore")}\n`,
    );
  });

  it("replaces an old block in place and keeps the lines around it", () => {
    const existing = `top\n${BLOCK_START}\nold line\n${BLOCK_END}\nbottom\n`;
    expect(updateGeneratedBlock(".gitignore", existing)).toBe(
      `top\n${block(".gitignore")}\nbottom\n`,
    );
  });

  it("keeps the user's lines after a block that lost its end marker", () => {
    const existing = `top\n${BLOCK_START}\n/.fennec/\nnode_modules/\ndist/\n`;
    expect(updateGeneratedBlock(".gitignore", existing)).toBe(
      `top\n${block(".gitignore")}\nnode_modules/\ndist/\n`,
    );
  });

  it("keeps .gitignore and .gitattributes themselves LF on Windows", () => {
    expect(GENERATED_BLOCKS[".gitattributes"]).toEqual(
      expect.arrayContaining([".gitignore text eol=lf", ".gitattributes text eol=lf"]),
    );
  });

  it("is stable: updating twice changes nothing", () => {
    for (const file of GENERATED_FILES) {
      const once = updateGeneratedBlock(file, "user line\r\n");
      expect(updateGeneratedBlock(file, once)).toBe(once);
    }
  });

  it("converts CRLF to LF", () => {
    expect(updateGeneratedBlock(".gitignore", "a\r\nb\r\n")).not.toContain("\r");
  });

  it("ignores .fennec/ and keeps project files LF and assets binary", () => {
    expect(GENERATED_BLOCKS[".gitignore"]).toContain("/.fennec/");
    expect(GENERATED_BLOCKS[".gitattributes"]).toEqual(
      expect.arrayContaining([
        "*.jsonl text eol=lf",
        "*.object.json text eol=lf",
        "*.[pP][nN][gG].json text eol=lf",
        "*.[wW][eE][bB][pP].json text eol=lf",
        "*.[pP][nN][gG] binary",
      ]),
    );
  });
});
