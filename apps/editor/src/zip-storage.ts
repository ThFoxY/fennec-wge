/**
 * A project in a zip file, for browsers that cannot open a folder. The file the user picked
 * is never changed: saving gives a new zip, with every other file of the first one in it.
 */

import { DEFAULT_READ_LIMITS } from "@fennec-wge/cli/project-rules";
import { MANIFEST_PATH } from "@fennec-wge/format";
import { unzipSync, zipSync } from "fflate";
import { MAX_SIZE_IN_MEMORY, type ProjectStorage, ProjectStorageError } from "./project-storage.ts";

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
  maxUnpackedSize = MAX_SIZE_IN_MEMORY,
): ProjectStorage {
  // shortcut: unpacks on the page's thread, move to a worker when large projects freeze it.
  const entries = unpack(name, zip, maxUnpackedSize);
  return storageOf(name, entries, projectRoot(name, [...entries.keys()]), download);
}

/** Gives a zip with nothing in it yet, for a new project: its files go in a folder. */
export function newZipStorage(
  folder: string,
  download: (name: string, zip: Blob) => void,
): ProjectStorage {
  return storageOf(`${folder}.zip`, new Map(), `${folder}/`, download);
}

function storageOf(
  name: string,
  files: ReadonlyMap<string, Uint8Array<ArrayBuffer>>,
  root: string,
  download: (name: string, zip: Blob) => void,
): ProjectStorage {
  let entries = files;
  return {
    name,
    place: { kind: "zip" },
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
      // Sorted, so the order of the edits does not change the bytes.
      const sorted = [...next].sort(([a], [b]) => (a < b ? -1 : 1));
      const packed = zipSync(Object.fromEntries(sorted), { mtime: ZIP_DATE });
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
  // fflate names entries its own way: the name it gives each file, then the real one.
  const names = new Map<string, string>();
  const real = new Set<string>();
  let size = 0;
  let packed = 0;
  try {
    const flags = utf8Flags(zip);
    let index = 0;
    const files = unzipSync(zip, {
      filter: (file) => {
        const isUtf8 = flags[index++] ?? false;
        if (file.name.endsWith("/")) return false;
        const path = isUtf8 ? file.name : decodeName(name, file.name);
        checkEntryName(name, path);
        if (names.has(file.name) || real.has(path)) {
          throw new ProjectStorageError(`${name} holds two files named ${path}`);
        }
        names.set(file.name, path);
        real.add(path);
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
    return new Map(
      (Object.entries(files) as [string, Uint8Array<ArrayBuffer>][]).map(([entry, bytes]) => [
        names.get(entry) ?? entry,
        bytes,
      ]),
    );
  } catch (error) {
    if (error instanceof ProjectStorageError) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new ProjectStorageError(`${name} is not a zip file Fennec can read: ${reason}`, {
      cause: error,
    });
  }
}

/**
 * Tells, for each entry in order, whether the zip says its name is UTF-8. fflate reads the
 * others as Latin-1 without saying so, and Windows writes UTF-8 names without that flag.
 */
function utf8Flags(zip: Uint8Array): boolean[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const flags: boolean[] = [];
  // The end record is last, before a comment of at most 65,535 bytes.
  let end = zip.length - 22;
  const first = Math.max(0, end - 65_535);
  while (end >= first && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < first) return flags;
  let offset = view.getUint32(end + 16, true);
  if (end >= 20 && view.getUint32(end - 20, true) === 0x07064b50) {
    // Zip64: the offset is in another record.
    offset = view.getUint32(view.getUint32(end - 12, true) + 48, true);
  }
  while (offset + 46 <= zip.length && view.getUint32(offset, true) === 0x02014b50) {
    flags.push((view.getUint16(offset + 8, true) & 0x800) !== 0);
    offset += 46;
    offset += [28, 30, 32].reduce((sum, at) => sum + view.getUint16(offset - 46 + at, true), 0);
  }
  return flags;
}

/** Reads as UTF-8 a name that fflate read as Latin-1: one character per byte. */
function decodeName(zipName: string, name: string): string {
  try {
    const bytes = Uint8Array.from(name, (character) => character.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (error) {
    throw new ProjectStorageError(
      `${zipName} holds a file whose name is not in UTF-8, ${JSON.stringify(name)}. Zip the folder again with a recent program`,
      { cause: error },
    );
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
