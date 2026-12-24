import { readFileSync, writeFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { strToU8, unzipSync, zipSync } from "fflate";
import { sampleFiles } from "../src/project-files.fixture.ts";

// An error in the page, or a warning from Solid, fails the test.
let pageErrors: string[] = [];
test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") pageErrors.push(message.text());
  });
  await page.goto("/");
});
test.afterEach(() => {
  expect(pageErrors, "errors in the page").toEqual([]);
});

/** The sample project in a folder of a zip, with a file that is not Fennec's. */
function sampleZip(changes: Record<string, string> = {}) {
  const files = new Map([...sampleFiles(), ["README.md", strToU8("My game")] as const]);
  for (const [path, text] of Object.entries(changes)) files.set(path, strToU8(text));
  const entries = [...files].map(([path, bytes]) => [`my-game/${path}`, bytes] as const);
  return {
    name: "my-game.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync(Object.fromEntries(entries))),
  };
}

function image(name: string) {
  const bytes = sampleFiles().get("assets/sprites/fennec.png") as Uint8Array;
  return { name, mimeType: "image/png", buffer: Buffer.from(bytes) };
}

const openZip = (page: Page, file: ReturnType<typeof sampleZip>) =>
  page.locator('input[aria-label="Open zip"]').setInputFiles(file);

/** Imports an image cut into a grid of 16 × 16 cells. */
async function importHero(page: Page) {
  await page.locator('input[aria-label="Import image"]').setInputFiles(image("My Hero.png"));
  const dialog = page.getByRole("dialog", { name: "Import image" });
  await expect(dialog.getByLabel("Path in the project")).toHaveValue("assets/my-hero.png");
  await dialog.getByLabel("Path in the project").fill("assets/sprites/fennec.png");
  await expect(dialog.getByText("The project already has")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Import" })).toBeDisabled();
  await dialog.getByLabel("Path in the project").fill("assets/hero.png");
  await dialog.getByLabel("Cut into a grid").check();
  await dialog.getByLabel("Cell width").fill("16");
  await dialog.getByLabel("Cell height").fill("16");
  await expect(dialog.getByLabel("Columns")).not.toHaveValue("1");
  await expect(dialog.locator("figure path")).toHaveAttribute("d", /^M0 0h16v16h-16z/);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "assets/hero.png" })).toBeFocused();
  await expect(page.getByText("Unsaved changes")).toBeVisible();
}

test("says how to open a project in this browser", async ({ page, browserName }) => {
  const folder = page.getByRole("button", { name: "Open folder" });
  if (browserName === "chromium") {
    await expect(folder).toBeVisible();
    await expect(page.getByText("pick the one that holds fennec.json")).toBeVisible();
  } else {
    await expect(folder).toBeHidden();
    await expect(page.getByText("so open a zip of it instead")).toBeVisible();
  }
});

test("opens a zip, imports an image and downloads the project", async ({ page }) => {
  await openZip(page, sampleZip());
  await expect(page.getByRole("heading", { name: "Scenes (2)" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Objects (4)" })).toBeVisible();
  await importHero(page);

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download zip" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("my-game.zip");
  await expect(page.getByRole("status")).toHaveText("Saved my-game.zip");
  await expect(page.getByText("Unsaved changes")).toBeHidden();
  await expect(page.getByText("No problems found.")).toBeVisible();

  const saved = unzipSync(new Uint8Array(readFileSync(await download.path())));
  for (const [path, bytes] of sampleFiles()) {
    expect(Buffer.from(saved[`my-game/${path}`] ?? []).equals(bytes), path).toBe(true);
  }
  expect(Buffer.from(saved["my-game/README.md"] ?? []).toString()).toBe("My game");
  expect(Buffer.from(saved["my-game/assets/hero.png"] ?? []).equals(image("").buffer)).toBe(true);
  expect(Buffer.from(saved["my-game/assets/hero.png.json"] ?? []).toString()).toContain(
    '"cellWidth": 16',
  );
});

test("changes the settings of an image with the keyboard alone", async ({ page }) => {
  await openZip(page, sampleZip());
  const button = page.getByRole("button", { name: "assets/sprites/gem-0.png" });
  await button.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "assets/sprites/gem-0.png" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Unsaved changes")).toBeHidden();
  await page.keyboard.press("Enter");
  await dialog.getByLabel("Filtering").selectOption("Pixel art");
  await dialog.getByRole("button", { name: "Apply" }).press("Enter");
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();
  await expect(page.getByText("Unsaved changes")).toBeVisible();
});

test("saves the image as it was imported, even if the file changes after", async ({
  page,
}, testInfo) => {
  await openZip(page, sampleZip());
  const file = testInfo.outputPath("hero.png");
  writeFileSync(file, image("").buffer);
  await page.locator('input[aria-label="Import image"]').setInputFiles(file);
  await page.getByRole("dialog").getByRole("button", { name: "Import" }).click();
  await expect(page.getByRole("button", { name: "assets/hero.png" })).toBeFocused();
  writeFileSync(file, "changed since");
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download zip" }).press("Enter");
  const saved = unzipSync(new Uint8Array(readFileSync(await (await downloading).path())));
  expect(Buffer.from(saved["my-game/assets/hero.png"] ?? []).equals(image("").buffer)).toBe(true);
  // The button is disabled once saved: the focus goes to the message, not back to the top.
  await expect(page.getByRole("status")).toBeFocused();
});

test("shows where a broken project is wrong, and does not save it", async ({ page }) => {
  await openZip(page, sampleZip({ "objects/coin.object.json": '{\n  "id": oops\n}\n' }));
  await expect(page.locator(".problems")).toContainText("objects/coin.object.json:2:");
  await expect(page.getByRole("button", { name: "Download zip" })).toBeDisabled();
});

test("keeps the open project when another file cannot be opened", async ({ page }) => {
  await openZip(page, sampleZip());
  await expect(page.getByRole("heading", { name: "Scenes (2)" })).toBeVisible();
  await openZip(page, { ...sampleZip(), name: "notes.zip", buffer: Buffer.from("not a zip") });
  await expect(page.getByRole("alert")).toContainText("notes.zip is not a zip file");
  await expect(page.getByRole("heading", { name: "Scenes (2)" })).toBeVisible();
});

test("opens a folder and saves into it", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium opens folders");
  // The picker is the system's window, which a test cannot drive: the browser's private file
  // system gives a real folder with the same API.
  const files = [...sampleFiles()].map(([path, bytes]) => [path, [...bytes]] as const);
  await page.evaluate(async (entries) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle("my-game", {
      create: true,
    });
    for (const [path, bytes] of [...entries, ["node_modules/x.txt", [1]] as const]) {
      const parts = path.split("/");
      const name = parts.pop() ?? "";
      let folder = root;
      for (const part of parts) folder = await folder.getDirectoryHandle(part, { create: true });
      const stream = await (await folder.getFileHandle(name, { create: true })).createWritable();
      await stream.write(new Uint8Array(bytes));
      await stream.close();
    }
    window.showDirectoryPicker = async () => root;
  }, files);

  const read = (path: string) =>
    page.evaluate(async (target) => {
      const parts = target.split("/");
      const name = parts.pop() ?? "";
      let folder = await (await navigator.storage.getDirectory()).getDirectoryHandle("my-game");
      for (const part of parts) folder = await folder.getDirectoryHandle(part);
      const file = await (await folder.getFileHandle(name)).getFile();
      return [...new Uint8Array(await file.arrayBuffer())];
    }, path);

  await page.getByRole("button", { name: "Open folder" }).click();
  await expect(page.getByRole("heading", { name: "Scenes (2)" })).toBeVisible();
  await importHero(page);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved my-game");
  await expect(page.getByText("No problems found.")).toBeVisible();
  for (const [path, bytes] of files) expect(await read(path), path).toEqual(bytes);
  expect(Buffer.from(await read("assets/hero.png")).equals(image("").buffer)).toBe(true);
  expect(await read("node_modules/x.txt")).toEqual([1]);
});
