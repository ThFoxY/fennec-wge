/**
 * How the editor gets files from the user and gives them back, in a browser or in the
 * desktop app.
 */
import { isTauri } from "@tauri-apps/api/core";
import { browserFolder } from "./browser-folder.ts";
import { folderLocation, folderStorage } from "./folder-storage.ts";
import type { ProjectLocation, ProjectStorage } from "./project-storage.ts";

declare global {
  interface Window {
    /** File System Access API: Chromium only, so TypeScript's DOM library leaves it out. */
    showDirectoryPicker?: (options: {
      id?: string;
      mode?: "read" | "readwrite";
    }) => Promise<FileSystemDirectoryHandle>;
  }
  interface FileSystemDirectoryHandle {
    /** Chromium only, as above. */
    requestPermission?: (options: { mode: "readwrite" }) => Promise<PermissionState>;
  }
}

/** Tells whether the editor can save into a folder here; other browsers use zip files. */
export function canPickFolder(): boolean {
  return isTauri() || window.showDirectoryPicker !== undefined;
}

/** Lets the user pick a project's folder; undefined when they close the picker. */
export async function pickFolder(): Promise<ProjectStorage | undefined> {
  if (isTauri()) {
    const { desktopFolder, pickDesktopFolder } = await import("./desktop-folder.ts");
    const path = await pickDesktopFolder("Open a Fennec project");
    return path === undefined ? undefined : folderStorage(desktopFolder(path));
  }
  const folder = await pickBrowserFolder("fennec-project");
  return folder === undefined ? undefined : folderStorage(browserFolder(folder));
}

/** Lets the user pick where to create projects; undefined when they close the picker. */
export async function pickLocation(): Promise<ProjectLocation | undefined> {
  if (isTauri()) {
    const { createDesktopFolder, desktopFolder, pickDesktopFolder } = await import(
      "./desktop-folder.ts"
    );
    const path = await pickDesktopFolder("Pick the folder that holds your games");
    if (path === undefined) return undefined;
    return folderLocation(desktopFolder(path), path, (name) => createDesktopFolder(path, name));
  }
  const folder = await pickBrowserFolder("fennec-location");
  if (folder === undefined) return undefined;
  return folderLocation(browserFolder(folder), folder.name, async (name) =>
    browserFolder(await folder.getDirectoryHandle(name, { create: true })),
  );
}

/** The browser remembers the last folder picked for each `id`. */
async function pickBrowserFolder(id: string): Promise<FileSystemDirectoryHandle | undefined> {
  try {
    return await window.showDirectoryPicker?.({ id, mode: "readwrite" });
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

/** Lets the user pick a zip, just after a click. Nothing happens when they close the picker. */
export function pickZip(onPick: (file: File) => void): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".zip";
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file !== undefined) onPick(file);
  });
  input.click();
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
