/** What the end-to-end tests of the editor share. */
import { readFileSync } from "node:fs";
import { test as base, expect, type Page } from "@playwright/test";
import { strToU8, unzipSync, zipSync } from "fflate";
import { sampleFiles } from "../src/project-files.fixture.ts";

export { expect };

/** What browsers without a GPU say about WebGPU and WebGL: the editor cannot avoid it. */
const GRAPHICS_WARNING = /WebGPU|WebGL|GL Driver Message|No available adapters/;
/**
 * Firefox may lay out the window while the page of a game loads. That page has no style sheet, so
 * nothing in it can show without its style.
 */
const LAYOUT_WARNING = /Layout was forced before the page was fully loaded.*\/play\.html/;

/**
 * Opens the editor. An error in the page, or a warning from Solid, fails the test, unless it
 * matches `expectedErrors`.
 */
export const test = base.extend<{ expectedErrors: RegExp | undefined }>({
  expectedErrors: [undefined, { option: true }],
  page: async ({ page, expectedErrors }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      const type = message.type();
      const text = message.text();
      if (type === "warning" && (GRAPHICS_WARNING.test(text) || LAYOUT_WARNING.test(text))) return;
      if (type === "error" || type === "warning") errors.push(text);
    });
    await page.goto("/");
    await use(page);
    const unexpected = errors.filter((text) => expectedErrors?.test(text) !== true);
    expect(unexpected, "errors in the page").toEqual([]);
  },
});

/** The sample project in a folder of a zip, with a file that is not Fennec's. */
export function sampleZip(changes: Record<string, string | Uint8Array<ArrayBuffer>> = {}) {
  const files = new Map([...sampleFiles(), ["README.md", strToU8("My game")] as const]);
  for (const [path, content] of Object.entries(changes)) {
    files.set(path, typeof content === "string" ? strToU8(content) : content);
  }
  const entries = [...files].map(([path, bytes]) => [`my-game/${path}`, bytes] as const);
  return {
    name: "my-game.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync(Object.fromEntries(entries))),
  };
}

/** Opens a project from a zip file. */
export const openZip = (page: Page, file: ReturnType<typeof sampleZip>) =>
  page.locator('input[aria-label="Open zip"]').setInputFiles(file);

/** Saves the project as a zip and gives its files, without the folder they are in. */
export async function download(page: Page): Promise<Map<string, Buffer>> {
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download zip" }).press("Enter");
  const path = await (await downloading).path();
  // The download starts just before the end of saving, which disables the buttons and fields.
  await expect(page.getByRole("status")).toHaveText(/^Saved /);
  const files = Object.entries(unzipSync(new Uint8Array(readFileSync(path))));
  return new Map(files.map(([name, bytes]) => [name.replace("my-game/", ""), Buffer.from(bytes)]));
}
