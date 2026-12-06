/**
 * The block Fennec generates and keeps up to date in a project's `.gitignore` and
 * `.gitattributes` (docs/adr/0036). Lines outside the block belong to the user.
 */
import { IMAGE_EXTENSIONS, imageSettingsPath } from "./project-paths.ts";

/** First line of a generated block. */
export const BLOCK_START = "# >>> fennec: generated block, do not edit";

/** Last line of a generated block. */
export const BLOCK_END = "# <<< fennec";

/** Lines of the generated block in each file, without the markers. */
export const GENERATED_BLOCKS: Readonly<
  Record<".gitignore" | ".gitattributes", readonly string[]>
> = {
  ".gitignore": ["# Local cache and editor state, never committed.", "/.fennec/"],
  ".gitattributes": [
    "# Project files are text with LF line endings on every OS.",
    ".gitignore text eol=lf",
    ".gitattributes text eol=lf",
    "fennec.json text eol=lf",
    "*.object.json text eol=lf",
    "scene.json text eol=lf",
    "*.jsonl text eol=lf",
    "*.events text eol=lf",
    // Image settings files (docs/adr/0048).
    ...IMAGE_EXTENSIONS.map(
      (extension) => `${imageSettingsPath(`*${anyCase(extension)}`)} text eol=lf`,
    ),
    "# Assets are binary: never converted or diffed as text. Extensions in any case.",
    ...[
      "png",
      "jpg",
      "jpeg",
      "gif",
      "webp",
      "ase",
      "aseprite",
      "ogg",
      "mp3",
      "wav",
      "ttf",
      "otf",
      "woff",
      "woff2",
    ].map((extension) => `*.${anyCase(extension)} binary`),
  ],
};

/**
 * A pattern for any case of an extension, `.[pP][nN][gG]`: Git matches attributes by
 * case on Linux, and Fennec accepts `HERO.PNG` as an image.
 */
function anyCase(extension: string): string {
  return extension.replaceAll(/[a-z]/g, (letter) => `[${letter}${letter.toUpperCase()}]`);
}

/** A file that holds a generated block. */
export type GeneratedFile = keyof typeof GENERATED_BLOCKS;

/** Paths of the files that hold a generated block. */
export const GENERATED_FILES = Object.keys(GENERATED_BLOCKS) as readonly GeneratedFile[];

/**
 * Returns the file's text with an up-to-date generated block. The block replaces the old
 * one in place, or is added at the end. Other lines are kept; line endings become LF.
 */
export function updateGeneratedBlock(file: GeneratedFile, existing: string | undefined): string {
  const block = [BLOCK_START, ...GENERATED_BLOCKS[file], BLOCK_END];
  const lines = (existing ?? "").replaceAll("\r\n", "\n").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  const start = lines.indexOf(BLOCK_START);
  if (start === -1) {
    return `${[...lines, ...(lines.length > 0 ? [""] : []), ...block].join("\n")}\n`;
  }
  const end = lines.indexOf(BLOCK_END, start + 1);
  // Without an end marker, keep every line after the start that Fennec did not generate.
  const generated = new Set<string>(Object.values(GENERATED_BLOCKS).flat());
  const after =
    end === -1
      ? lines.slice(start + 1).filter((line) => !generated.has(line))
      : lines.slice(end + 1);
  return `${[...lines.slice(0, start), ...block, ...after].join("\n")}\n`;
}
