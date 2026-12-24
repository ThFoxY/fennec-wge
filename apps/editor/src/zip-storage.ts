/**
 * A project in a zip file, for browsers that cannot open a folder. The file the user picked
 * is never changed: saving gives a new zip, with every other file of the first one in it.
 */

import { DEFAULT_READ_LIMITS } from "@fennec-wge/cli/project-rules";
import { MANIFEST_PATH } from "@fennec-wge/format";
import { unzipSync, zipSync } from "fflate";
import { type ProjectStorage, ProjectStorageError } from "./project-storage.ts";

/** Most bytes a zip may hold once unpacked: a small zip can claim to hold terabytes. */
export const MAX_UNPACKED_SIZE = 1024 * 1024 * 1024;

/** Every file gets this date, so the same project gives the same zip. */
const ZIP_DATE = new Date(1980, 0, 1);

/**
 * Opens a zip. The project is where its `fennec.json` is: at the top, or in a folder, as
 * zips of a folder have it. `download` gives the user the zip made by saving.
 */
export function zipStorage(
  name: string,
  zip: Uint8Array,
  download: (name: string, zip: Blob) => void,
  maxUnpackedSize = MAX_UNPACKED_SIZE,
): ProjectStorage {
  // shortcut: unpacks on the page's thread, move to a worker when large projects freeze it.
  let entries = unpack(name, zip, maxUnpackedSize);
  const root = projectRoot(name, [...entries.keys()]);
  return {
    name,
    saveLabel: "Download zip",
    async list() {
      return new Map(
        [...entries]
          .filter(([path]) => path.startsWith(root))
          .map(([path, bytes]) => [path.slice(root.length), new Blob([bytes])]),
      );
    },
    async apply({ write, remove }) {
      const next = new Map(entries);
      for (const [path, content] of write) {
        next.set(root + path, new Uint8Array(await content.arrayBuffer()));
      }
      for (const path of remove) next.delete(root + path);
      const packed = zipSync(Object.fromEntries(next), { mtime: ZIP_DATE });
      download(name, new Blob([packed], { type: "application/zip" }));
      entries = next;
    },
  };
}

function unpack(
  name: string,
  zip: Uint8Array,
  maxUnpackedSize: number,
): Map<string, Uint8Array<ArrayBuffer>> {
  const names = new Set<string>();
  let size = 0;
  let packed = 0;
  try {
    const files = unzipSync(zip, {
      filter: (file) => {
        if (file.name.endsWith("/")) return false;
        checkEntryName(name, file.name);
        if (names.has(file.name)) {
          throw new ProjectStorageError(`${name} holds two files named ${file.name}`);
        }
        names.add(file.name);
        // The sizes are only what the zip claims. An entry stored as is takes its packed size,
        // whatever it claims, and entries that share bytes claim more than the zip holds.
        size += Math.max(file.size, file.originalSize);
        packed += file.size;
        if (packed > zip.length) {
          throw new ProjectStorageError(`${name} is damaged: its files overlap`);
        }
        if (size > maxUnpackedSize || names.size > DEFAULT_READ_LIMITS.maxEntries) {
          throw new ProjectStorageError(`${name} is too large for Fennec to open`);
        }
        return true;
      },
    });
    return new Map(Object.entries(files) as [string, Uint8Array<ArrayBuffer>][]);
  } catch (error) {
    if (error instanceof ProjectStorageError) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new ProjectStorageError(`${name} is not a zip file Fennec can read: ${reason}`, {
      cause: error,
    });
  }
}

/** Refuses names that would leave the folder the zip is unpacked in, on any system. */
function checkEntryName(zipName: string, path: string): void {
  const parts = path.split("/");
  const unsafe = parts.some((part) => part === "" || part === "." || part === "..");
  if (unsafe || /[\\\p{Cc}]|^[a-z]:|^__proto__$/iu.test(path)) {
    throw new ProjectStorageError(
      `${zipName} holds a file with an unsafe name, ${JSON.stringify(path)}`,
    );
  }
}

/** The folder of the project in the zip, such as `my-game/`, or `""` for the top. */
function projectRoot(name: string, paths: readonly string[]): string {
  const depth = (path: string) => path.split("/").length;
  const manifests = paths
    .filter((path) => path === MANIFEST_PATH || path.endsWith(`/${MANIFEST_PATH}`))
    .sort((a, b) => depth(a) - depth(b));
  const [first, second] = manifests;
  if (first === undefined) {
    throw new ProjectStorageError(`${name} has no ${MANIFEST_PATH}, so it is not a Fennec project`);
  }
  if (second !== undefined && depth(first) === depth(second)) {
    throw new ProjectStorageError(`${name} holds several projects: ${first} and ${second}`);
  }
  return first.slice(0, -MANIFEST_PATH.length);
}
