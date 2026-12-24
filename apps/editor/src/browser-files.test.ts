import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guardClosing } from "./browser-files.ts";

type CloseHandler = (event: { preventDefault(): void }) => Promise<void>;

// The desktop app's window and its confirm, which answers later, unlike a browser's.
const desktop = vi.hoisted(() => ({
  inApp: false,
  answer: false,
  handler: undefined as CloseHandler | undefined,
}));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => desktop.inApp }));
vi.mock("@tauri-apps/plugin-dialog", () => ({}));
vi.mock("@tauri-apps/plugin-fs", () => ({}));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    onCloseRequested: async (handler: CloseHandler) => {
      desktop.handler = handler;
    },
  }),
}));

const confirm = vi.fn(async () => desktop.answer);
let page: EventTarget;
beforeEach(() => {
  desktop.inApp = true;
  desktop.handler = undefined;
  confirm.mockClear();
  page = Object.assign(new EventTarget(), { confirm });
  vi.stubGlobal("window", page);
  vi.stubGlobal("HTMLInputElement", class {});
});
afterEach(() => vi.unstubAllGlobals());

/** Sends an event to the page, and tells whether the page stopped it. */
const stops = (type: string) => !page.dispatchEvent(new Event(type, { cancelable: true }));

/** Closes the app's window, and tells whether it stayed open. */
async function staysOpen(): Promise<boolean> {
  const handler = await vi.waitUntil(() => desktop.handler);
  const preventDefault = vi.fn();
  await handler({ preventDefault });
  return preventDefault.mock.calls.length > 0;
}

describe("guardClosing", () => {
  it.each([false, true])("asks before the page reloads (desktop app: %s)", (inApp) => {
    desktop.inApp = inApp;
    let question: string | undefined;
    guardClosing(() => question);
    expect(stops("beforeunload")).toBe(false);
    question = "Lose the changes?";
    expect(stops("beforeunload")).toBe(true);
  });

  it("closes the app's window without asking when nothing would be lost", async () => {
    guardClosing(() => undefined);
    expect(await staysOpen()).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("waits for the answer before closing the app's window", async () => {
    guardClosing(() => "Lose the changes?");
    desktop.answer = false;
    expect(await staysOpen()).toBe(true);
    desktop.answer = true;
    expect(await staysOpen()).toBe(false);
    expect(confirm).toHaveBeenCalledWith("Lose the changes?");
  });

  it("hides the web view's menu, which can reload, in the app only", () => {
    guardClosing(() => undefined);
    expect(stops("contextmenu")).toBe(true);
    page = new EventTarget();
    vi.stubGlobal("window", page);
    desktop.inApp = false;
    guardClosing(() => undefined);
    expect(stops("contextmenu")).toBe(false);
  });
});
