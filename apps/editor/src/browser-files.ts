/**
 * How the browser gives files to the editor and takes them back.
 */
import { folderStorage } from "./folder-storage.ts";
import type { ProjectStorage } from "./project-storage.ts";

declare global {
  interface Window {
    /** File System Access API: Chromium only, so TypeScript's DOM library leaves it out. */
    showDirectoryPicker?: (options: {
      id?: string;
      mode?: "read" | "readwrite";
    }) => Promise<FileSystemDirectoryHandle>;
  }
}

/** Tells whether this browser can open a folder; the others use zip files. */
export function canPickFolder(): boolean {
  return window.showDirectoryPicker !== undefined;
}

/** Lets the user pick a project folder; undefined when they close the picker. */
export async function pickFolder(): Promise<ProjectStorage | undefined> {
  try {
    const folder = await window.showDirectoryPicker?.({ id: "fennec-project", mode: "readwrite" });
    return folder === undefined ? undefined : folderStorage(folder);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return undefined;
    throw error;
  }
}

/** Gives a file to the user, as a download. */
export function download(name: string, content: Blob): void {
  const url = URL.createObjectURL(content);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // The browser reads the file after this call: free it once the download has surely begun.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
