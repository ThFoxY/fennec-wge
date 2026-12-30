/**
 * Which sections of events are folded (docs/adr/0078): how one person looks at a sheet, kept on
 * this device and never in the project.
 */
import { createSignal } from "solid-js";

const KEY = "fennec.events.folded";
/** Enough for many projects, and never a list that only grows. */
const MAX_KEPT = 1000;

function read(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter((key) => typeof key === "string") : [];
  } catch {
    // The user may forbid sites to keep data.
    return [];
  }
}

/** The sections folded, by their keys. */
export function createFoldedSections() {
  const [folded, setFolded] = createSignal<ReadonlySet<string>>(new Set(read()));
  return {
    isFolded: (key: string) => folded().has(key),
    fold(keys: readonly string[], isFolded: boolean) {
      const next = new Set(folded());
      for (const key of keys) {
        next.delete(key);
        if (isFolded) next.add(key);
      }
      setFolded(next);
      try {
        localStorage.setItem(KEY, JSON.stringify([...next].slice(-MAX_KEPT)));
      } catch {
        // As above: the choice lasts until the page closes.
      }
    },
  };
}
