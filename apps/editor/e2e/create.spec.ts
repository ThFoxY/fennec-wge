import type { Page } from "@playwright/test";
import { sampleFiles } from "../src/project-files.fixture.ts";
import { download, expect, openZip, sampleZip, test } from "./editor-page.ts";

const SHEET = Buffer.from(sampleFiles().get("assets/sprites/fennec.png") ?? []);

/** Imports the sample sprite sheet as `assets/hero.png`, cut into cells of 16 × 16. */
async function importHero(page: Page) {
  await page
    .locator('input[aria-label="Import image"]')
    .setInputFiles({ name: "Hero.png", mimeType: "image/png", buffer: SHEET });
  const dialog = page.getByRole("dialog", { name: "Import image" });
  await dialog.getByLabel("Cut into a grid").check();
  await dialog.getByLabel("Cell width").fill("16");
  await dialog.getByLabel("Cell height").fill("16");
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(dialog).toBeHidden();
}

/** Makes an object from the hero, and places it in the scene shown. */
async function placeHero(page: Page) {
  await page.getByRole("button", { name: "New object from assets/hero.png" }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "New object from assets/hero.png" });
  await expect(dialog.getByLabel("Name")).toHaveValue("Hero");
  await dialog.getByLabel(/^Cell, from 0 to/).fill("1");
  await expect(dialog.locator("figure path")).toHaveAttribute("d", "M16 0h16v16h-16z");
  await dialog.getByRole("button", { name: "Create" }).press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status")).toContainText("Added Hero");
  // The browser gives the focus back to the button that opened the dialog.
  await expect(page.getByRole("button", { name: "New object from assets/hero.png" })).toBeFocused();
  await page.getByRole("button", { name: "Hero", exact: true }).click();
  await page.locator(".scene-view").press("Enter");
  await expect(page.locator(".scene-info p").first()).toContainText("Hero at");
}

test("makes a level from nothing, in a new folder or a new zip", async ({ page, browserName }) => {
  // The picker is the system's window: the browser's private file system stands for the disk.
  await page.evaluate(() => {
    if (window.showDirectoryPicker === undefined) return;
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle("new-game", { create: true });
  });
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Name").fill("Desert Run");
  await dialog.getByLabel("Width").fill("320");
  await dialog.getByLabel("Height").fill("180");
  const inFolder = browserName === "chromium";
  await dialog.getByRole("button", { name: inFolder ? "Pick a folder" : "Create" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: "Desert Run" })).toBeVisible();
  await expect(page.getByText("No problems found.")).toBeVisible();
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  await expect(page.locator(".scene-view svg")).toHaveAttribute("data-drawn", "true");

  await importHero(page);
  await placeHero(page);
  if (inFolder) {
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toHaveText("Saved new-game");
    // Opened again from what is on the disk.
    await page.getByRole("button", { name: "Open folder" }).click();
    await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  } else {
    const saved = await download(page);
    const zip = [...saved].map(
      ([path, bytes]) => [path.replace("desert-run/", ""), bytes] as const,
    );
    expect(zip.map(([path]) => path).sort()).toEqual([
      ".gitattributes",
      ".gitignore",
      "assets/hero.png",
      "assets/hero.png.json",
      "fennec.json",
      "objects/hero.object.json",
      "scenes/level-1/instances.jsonl",
      "scenes/level-1/scene.json",
    ]);
  }
  await expect(page.getByText("No problems found.")).toBeVisible();
  await expect(page.getByText("Unsaved changes")).toBeHidden();
  await expect(page.getByRole("listbox", { name: "Instances of Main (1)" })).toBeVisible();
});

test("adds a scene, opens it, and undoes it", async ({ page }) => {
  await openZip(page, sampleZip());
  await page.getByRole("button", { name: "New scene" }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "New scene" });
  await dialog.getByLabel("Name").fill("Level 1");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog.getByRole("alert")).toContainText('already has the name "Level 1"');
  await dialog.getByLabel("Name").fill("Cave");
  await dialog.getByLabel("Width").fill("2000");
  await dialog.getByLabel("Background color").fill("#102030");
  await dialog.getByLabel("Name").press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "New scene" })).toBeFocused();
  await expect(page.getByRole("application", { name: "Scene Cave" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("application", { name: "Scene Level 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cave", exact: true })).toBeHidden();
});

test("does not create a project over another one", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium picks a folder");
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle("my-game", { create: true });
    await folder.getFileHandle("fennec.json", { create: true });
    let picks = 0;
    // Closed without a folder the first time.
    window.showDirectoryPicker = async () => {
      if (picks++ === 0) throw new DOMException("closed", "AbortError");
      return folder;
    };
  });
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  const pick = dialog.getByRole("button", { name: "Pick a folder" });
  await pick.click();
  await expect(pick).toBeEnabled();
  await expect(dialog.getByRole("alert")).toBeEmpty();
  await pick.click();
  await expect(dialog.getByRole("alert")).toContainText("my-game already holds fennec.json");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("alert")).toBeEmpty();
});
