/**
 * How the editor gets files from the user and gives them back, in a browser or in the
 * desktop app.
 */
import { isTauri } from "@tauri-apps/api/core";
import { browserFolder } from "./browser-folder.ts";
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

/** Tells whether the editor can save into a folder here; other browsers use zip files. */
export function canPickFolder(): boolean {
  return isTauri() || window.showDirectoryPicker !== undefined;
}

/**
 * Lets the user pick a folder; undefined when they close the picker. Only the desktop app can
 * show a title.
 */
export async function pickFolder(title: string): Promise<ProjectStorage | undefined> {
  if (isTauri()) {
    const { pickDesktopFolder } = await import("./desktop-folder.ts");
    const folder = await pickDesktopFolder(title);
    return folder === undefined ? undefined : folderStorage(folder);
  }
  try {
    const folder = await window.showDirectoryPicker?.({ id: "fennec-project", mode: "readwrite" });
    return folder === undefined ? undefined : folderStorage(browserFolder(folder));
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return undefined;
    throw error;
  }
}

/**
 * Asks the user before the page closes or reloads, or the window closes, while `question`
 * gives something to ask. Browsers show their own words. Returns how to stop.
 */
export function guardClosing(question: () => string | undefined): () => void {
  if (isTauri()) {
    void import("./desktop-folder.ts").then(({ askBeforeClosing }) => askBeforeClosing(question));
    // The web view's menu can reload the page, and macOS does so without asking.
    window.addEventListener("contextmenu", (event) => {
      if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
    });
  }
  const warn = (event: BeforeUnloadEvent) => {
    if (question() !== undefined) event.preventDefault();
  };
  window.addEventListener("beforeunload", warn);
  return () => window.removeEventListener("beforeunload", warn);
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
