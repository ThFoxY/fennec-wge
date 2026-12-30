/** The two colors of a comment or a section (docs/adr/0078, docs/adr/0080). */
import type { SectionColors } from "@fennec-wge/compiler";

const COLORED = /^\[(#[0-9a-f]{6}) (#[0-9a-f]{6})\] ?/i;

/** A comment without the colors its first line may start with. */
export function splitComment(comment: string): {
  readonly text: string;
  readonly colors: SectionColors | undefined;
} {
  const [found, background, text] = COLORED.exec(comment) ?? [];
  if (found === undefined || background === undefined || text === undefined) {
    return { text: comment, colors: undefined };
  }
  return {
    text: comment.slice(found.length),
    colors: { background: background.toLowerCase(), text: text.toLowerCase() },
  };
}

/** The text of a comment in the file, with its colors. No text means no comment. */
export function joinComment(text: string, colors: SectionColors | undefined): string {
  if (colors === undefined || text.trim() === "") return text;
  return `[${colors.background} ${colors.text}] ${text}`;
}

/** The least contrast between a text and its background that everyone can read (WCAG 2, AA). */
export const MIN_CONTRAST = 4.5;

const luminance = (color: string): number => {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
    const part = Number.parseInt(color.slice(start, start + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

/** The contrast between two colors, from 1 to 21. */
export function contrastOf({ background, text }: SectionColors): number {
  const [light = 0, dark = 0] = [luminance(background), luminance(text)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/** The colors for the styles of the page. */
export const colorStyle = (colors: SectionColors | undefined) => ({
  "--back": colors?.background,
  "--front": colors?.text,
});
