import { writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { sampleFiles } from "../src/project-files.fixture.ts";
import { download, expect, openZip, sampleZip, test } from "./editor-page.ts";

function image(name: string) {
  const bytes = sampleFiles().get("assets/sprites/fennec.png") as Uint8Array;
  return { name, mimeType: "image/png", buffer: Buffer.from(bytes) };
}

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
  await expect(page.getByRole("button", { name: "assets/hero.png", exact: true })).toBeFocused();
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

  const saved = await download(page);
  await expect(page.getByRole("status")).toHaveText("Saved my-game.zip");
  await expect(page.getByText("Unsaved changes")).toBeHidden();
  await expect(page.getByText("No problems found.")).toBeVisible();

  for (const [path, bytes] of sampleFiles()) {
    expect(saved.get(path)?.equals(bytes), path).toBe(true);
  }
  expect(saved.get("README.md")?.toString()).toBe("My game");
  expect(saved.get("assets/hero.png")?.equals(image("").buffer)).toBe(true);
  expect(saved.get("assets/hero.png.json")?.toString()).toContain('"cellWidth": 16');
});

test("changes the settings of an image with the keyboard alone", async ({ page }) => {
  await openZip(page, sampleZip());
  const button = page.getByRole("button", { name: "assets/sprites/gem-0.png", exact: true });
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

test("opens an image again as soon as its dialog closes", async ({ page }) => {
  await openZip(page, sampleZip());
  const name = "assets/sprites/gem-0.png";
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("dialog", { name })).toBeVisible();
  // The browser says that a dialog closed a moment later: both happen before that.
  await page.evaluate((path) => {
    document.querySelector("dialog")?.close();
    document.querySelector<HTMLElement>(`button[data-image="${path}"]`)?.click();
  }, name);
  await page.getByRole("dialog", { name }).getByLabel("Filtering").selectOption("Pixel art");
});

test("saves the image as it was imported, even if the file changes after", async ({
  page,
}, testInfo) => {
  await openZip(page, sampleZip());
  const file = testInfo.outputPath("hero.png");
  writeFileSync(file, image("").buffer);
  await page.locator('input[aria-label="Import image"]').setInputFiles(file);
  await page.getByRole("dialog").getByRole("button", { name: "Import" }).click();
  await expect(page.getByRole("button", { name: "assets/hero.png", exact: true })).toBeFocused();
  writeFileSync(file, "changed since");
  const saved = await download(page);
  expect(saved.get("assets/hero.png")?.equals(image("").buffer)).toBe(true);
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
