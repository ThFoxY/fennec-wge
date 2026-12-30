/**
 * The projects opened on this device (docs/adr/0085), for the home page. Kept in the
 * browser's database, which the desktop app has too: never in a project.
 */
import { type SceneStyle, toPrintable } from "@fennec-wge/format";

/** Where a project is. A zip has no address: the user picks it again. */
export type ProjectPlace =
  | { readonly kind: "folder"; readonly handle: FileSystemDirectoryHandle }
  /** The path is only to show and compare: the desktop app keeps its own, by project ID. */
  | { readonly kind: "desktop"; readonly path: string }
  | { readonly kind: "zip" };

/** A picture as bytes: some browsers do not keep a `Blob` in their database. */
export interface StoredPicture {
  readonly bytes: ArrayBuffer;
  readonly type: string;
}

/** What the home page shows of a project. */
export interface RecentProject {
  /** The ID in its `fennec.json`. */
  readonly id: string;
  readonly name: string;
  readonly style: SceneStyle;
  readonly gameType: string;
  readonly place: ProjectPlace;
  /** The path of its folder; in a browser, the name of the folder or of the zip. */
  readonly where: string;
  /** In milliseconds since 1970. */
  readonly openedAt: number;
  readonly isPinned: boolean;
  /** True when its folder was not there the last time. */
  readonly isMissing: boolean;
  readonly picture?: StoredPicture | undefined;
  /** True when its author chose the picture, which can then be removed. */
  readonly isPictureChosen: boolean;
}

/** How the home page sorts projects. */
export type RecentOrder = "opened" | "name";

const DATABASE = "fennec";
const STORE = "projects";

/** Runs one request on the stored projects. */
async function inStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const opening = indexedDB.open(DATABASE, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore(STORE, { keyPath: "id" });
  const database = await settled(opening);
  try {
    const transaction = database.transaction(STORE, mode);
    const request = run(transaction.objectStore(STORE));
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    return request.result;
  } finally {
    database.close();
  }
}

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Gives every project remembered, in no order. */
export const listRecent = (): Promise<RecentProject[]> =>
  inStore("readonly", (store) => store.getAll());

/** Forgets a project. Its files stay. */
export const removeRecent = (id: string): Promise<undefined> =>
  inStore("readwrite", (store) => store.delete(id));

/**
 * Changes what is remembered of a project, from what it was: undefined for one not in the
 * list, which stays out when `change` gives undefined.
 */
export async function updateRecent(
  id: string,
  change: (before: RecentProject | undefined) => RecentProject | undefined,
): Promise<void> {
  await inStore("readwrite", (store) => {
    const request: IDBRequest<RecentProject | undefined> = store.get(id);
    request.onsuccess = () => {
      const after = change(request.result);
      if (after !== undefined) store.put(after);
    };
    return request;
  });
}

/** The projects whose name or place holds the words searched, in order. */
export function sortRecent(
  projects: readonly RecentProject[],
  order: RecentOrder,
  search: string,
): RecentProject[] {
  const words = search.toLowerCase().split(/\s+/);
  return projects
    .filter(({ name, where }) => {
      const text = `${name} ${where}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => (order === "name" ? a.name.localeCompare(b.name) : b.openedAt - a.openedAt));
}

/** Where a project is, to show: `toPrintable` doubles the `\` of Windows, which hides nothing. */
export const showPlace = ({ where }: Pick<RecentProject, "where">): string =>
  toPrintable(where).replaceAll("\\\\", "\\");

/** Writes a moment as people say it: `Today, 10:42`, `Yesterday, 18:05`, `22 December`. */
export function describeMoment(moment: number, now: number): string {
  const date = new Date(moment);
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const today = new Date(now);
  if (date.toDateString() === today.toDateString()) return `Today, ${time}`;
  // From noon, so that a day of 23 or 25 hours changes nothing.
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1, 12);
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
}
