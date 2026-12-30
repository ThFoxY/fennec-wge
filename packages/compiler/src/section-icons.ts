/** The icons a section of events may have (docs/adr/0078). */
import type { EventSheetIssue } from "./issues.ts";
import type { EventSheet, SheetItem } from "./syntax-tree.ts";

/** Names of the icons the editor ships for sections, all from Lucide. */
export const SECTION_ICONS = [
  "gamepad-2",
  "gem",
  "heart",
  "flag",
  "star",
  "crown",
  "trophy",
  "target",
  "swords",
  "sword",
  "shield",
  "bomb",
  "flame",
  "zap",
  "skull",
  "ghost",
  "bug",
  "crosshair",
  "footprints",
  "person-standing",
  "users",
  "cat",
  "bird",
  "bone",
  "leaf",
  "tree-pine",
  "flower",
  "mountain",
  "sun",
  "moon",
  "cloud",
  "droplet",
  "snowflake",
  "wind",
  "key",
  "lock",
  "door-open",
  "castle",
  "house",
  "map",
  "map-pin",
  "compass",
  "coins",
  "gift",
  "puzzle",
  "dices",
  "music",
  "volume-2",
  "timer",
  "hourglass",
  "camera",
  "clapperboard",
  "message-square",
  "rocket",
  "car",
  "ship",
  "plane",
  "anchor",
  "lightbulb",
  "wrench",
] as const;

const KNOWN: ReadonlySet<string> = new Set(SECTION_ICONS);

/** A warning for each section with an icon the editor does not have. The game runs the same. */
export function unknownIcons(sheet: EventSheet): EventSheetIssue[] {
  const issues: EventSheetIssue[] = [];
  const visit = (item: SheetItem): void => {
    if (item.kind !== "section") return;
    const { icon, body } = item;
    if (icon !== undefined && !KNOWN.has(icon.name)) {
      issues.push({
        code: "unknown-icon",
        ...icon.at,
        message: `Fennec has no icon named ${icon.name} for a section: pick one in the editor, or remove it`,
      });
    }
    body.forEach(visit);
  };
  sheet.items.forEach(visit);
  return issues;
}
