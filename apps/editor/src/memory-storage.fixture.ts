/** Test helper: a project storage in memory, which remembers what each save changed. */
import { sampleFiles } from "./project-files.fixture.ts";
import type { ProjectStorage, StorageChanges } from "./project-storage.ts";

export function memoryStorage(
  files: Map<string, Uint8Array<ArrayBuffer> | string> = sampleFiles(),
) {
  const blobs = new Map<string, Blob>([...files].map(([path, data]) => [path, new Blob([data])]));
  const saves: StorageChanges[] = [];
  const storage: ProjectStorage = {
    name: "sample",
    place: { kind: "zip" },
    saveLabel: "Save",
    // New blobs each time, as a real storage gives.
    list: async () => new Map([...blobs].map(([path, blob]) => [path, blob.slice()])),
    apply: async (changes) => {
      saves.push(changes);
      for (const [path, blob] of changes.write) blobs.set(path, blob);
      for (const path of changes.remove) {
        if (!blobs.delete(path)) throw new Error(`${path} is not there`);
      }
    },
  };
  return { storage, blobs, saves };
}
