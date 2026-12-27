/**
 * What the editor and the page that plays a game say to each other (docs/adr/0076). The page is
 * isolated: messages are all they share.
 */
import type { Project } from "@fennec-wge/format";

/** A game to play, from the editor. */
export interface PlayGame {
  readonly project: Project;
  readonly sceneId: string;
  readonly images: ReadonlyMap<string, Blob>;
  /** The scene's events, as a JavaScript module; undefined when it has none. */
  readonly events: string | undefined;
}

/** What the page says: it can take a game, the game runs, or it stopped. */
export type PlayMessage =
  | { readonly type: "ready" }
  | { readonly type: "running" }
  | { readonly type: "stopped"; readonly reason: string };

/** Longest reason shown. */
const MAX_REASON_LENGTH = 1000;

/** Reads a message of the page. It runs the code of a project: it may say anything. */
export function readPlayMessage(data: unknown): PlayMessage | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const { type, reason } = data as { readonly type?: unknown; readonly reason?: unknown };
  if (type === "ready" || type === "running") return { type };
  if (type !== "stopped" || typeof reason !== "string") return undefined;
  return { type, reason: reason.slice(0, MAX_REASON_LENGTH) };
}
