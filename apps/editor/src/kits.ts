/**
 * What a new project can start from (docs/adr/0088): the styles of a scene, and the types of
 * game. A type is a kit, a project in `kits/`, checked like any other.
 */
import { classifyPath, type ObjectDefinition } from "@fennec-wge/format";
import type { IconName } from "./icon.tsx";

/** A choice shown as a card. Those without `isReady` say "Coming soon". */
export interface Choice {
  readonly id: string;
  readonly name: string;
  readonly icon: IconName;
  readonly description: string;
  readonly isReady?: boolean;
}

export const STYLES: readonly Choice[] = [
  {
    id: "2d",
    name: "2D",
    icon: "image",
    description: "Flat worlds seen from the side or from above",
    isReady: true,
  },
  {
    id: "isometric",
    name: "Isometric",
    icon: "box",
    description: "A tilted view of a world made of tiles",
  },
  {
    id: "2.5d",
    name: "2.5D",
    icon: "layers",
    description: "Flat characters in a world with depth",
  },
  {
    id: "retro-3d",
    name: "Retro 3D",
    icon: "gamepad-2",
    description: "Low-detail 3D, like early consoles",
  },
  { id: "3d", name: "3D", icon: "cuboid", description: "Full 3D worlds, lights and cameras" },
  { id: "vr", name: "Virtual reality", icon: "scan", description: "Played with a headset" },
];

/** The type of a project that starts with nothing. */
export const EMPTY_TYPE = "empty";

export const GAME_TYPES: readonly Choice[] = [
  {
    id: EMPTY_TYPE,
    name: "Empty",
    icon: "square-dashed",
    description: "One empty scene. Nothing to remove before you start.",
    isReady: true,
  },
  {
    id: "platformer",
    name: "Platformer",
    icon: "footprints",
    description: "Run and jump from ledge to ledge, and collect gems.",
    isReady: true,
  },
  {
    id: "top-down",
    name: "Top-down",
    icon: "map",
    description: "Walk in eight directions between walls, and collect gems.",
    isReady: true,
  },
  { id: "shoot-em-up", name: "Shoot’em up", icon: "rocket", description: "" },
  { id: "brick-breaker", name: "Brick breaker", icon: "brick-wall", description: "" },
  { id: "puzzle", name: "Puzzle", icon: "puzzle", description: "" },
  { id: "point-and-click", name: "Point and click", icon: "mouse-pointer-click", description: "" },
  { id: "role-playing", name: "Role-playing", icon: "swords", description: "" },
  { id: "metroidvania", name: "Metroidvania", icon: "waypoints", description: "" },
  { id: "roguelike", name: "Roguelike", icon: "dices", description: "" },
  { id: "tower-defense", name: "Tower defense", icon: "tower-control", description: "" },
  { id: "endless-runner", name: "Endless runner", icon: "zap", description: "" },
  { id: "fighting", name: "Fighting", icon: "sword", description: "" },
  { id: "visual-novel", name: "Visual novel", icon: "message-square", description: "" },
  { id: "racing", name: "Racing", icon: "car", description: "" },
  { id: "strategy", name: "Strategy", icon: "crown", description: "" },
];

// shortcut: the texts of every kit are in the page, a few KB each; load them when there are many.
const TEXTS = import.meta.glob<string>("../kits/**/*.{json,jsonl,events}", {
  eager: true,
  import: "default",
  query: "?raw",
});

/** Not inlined: the page may not fetch `data:` addresses (docs/adr/0068). */
const PICTURES = import.meta.glob<string>("../kits/**/*.png", {
  eager: true,
  import: "default",
  query: "?url&no-inline",
});

/** The entries of one kit, by project path. */
function inKit(entries: Readonly<Record<string, string>>, type: string): [string, string][] {
  const root = `../kits/${type}/`;
  return Object.entries(entries).flatMap(([path, entry]) =>
    path.startsWith(root) ? [[path.slice(root.length), entry]] : [],
  );
}

/** The files of a kit, by project path; none for an empty project. */
export async function readKit(type: string): Promise<Map<string, Blob>> {
  const files = new Map(inKit(TEXTS, type).map(([path, text]) => [path, new Blob([text])]));
  const pictures = inKit(PICTURES, type).map(async ([path, url]) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Cannot load ${path} of the kit ${type}`);
    files.set(path, await response.blob());
  });
  await Promise.all(pictures);
  return files;
}

/** The folders a kit sorts its objects in. */
export function kitFolders(type: string): string[] {
  const folders = inKit(TEXTS, type)
    .filter(([path]) => classifyPath(path).kind === "object")
    .map(([, text]) => (JSON.parse(text) as ObjectDefinition).folder);
  return [...new Set(folders)].sort();
}
