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

/**
 * Makes the picker give the folder `games`, with these folders in it. The picker is the
 * system's window: the browser's private file system stands for the disk.
 */
const useGamesFolder = (page: Page, ...taken: string[]) =>
  page.evaluate(async (names) => {
    const root = await navigator.storage.getDirectory();
    const games = await root.getDirectoryHandle("games", { create: true });
    for (const name of names) await games.getDirectoryHandle(name, { create: true });
    window.showDirectoryPicker = async () => games;
  }, taken);

test("makes a level from nothing, in a new folder or a new zip", async ({ page, browserName }) => {
  const inFolder = browserName === "chromium";
  if (inFolder) await useGamesFolder(page);
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Name of the game").fill("Desert Run");
  await expect(dialog.getByLabel("Name of the folder")).toHaveValue("desert-run");
  await dialog.getByLabel("Resolution").selectOption("Custom");
  await dialog.getByLabel("Width").fill("320");
  await dialog.getByLabel("Height").fill("180");
  await dialog.getByText("Empty", { exact: true }).click();
  await expect(dialog.getByRole("radio", { name: /Roguelike/ })).toBeDisabled();
  const create = dialog.getByRole("button", { name: "Create project" });
  if (inFolder) {
    await expect(create).toBeDisabled();
    await dialog.getByRole("button", { name: "Browse" }).click();
    await expect(dialog.getByText("Creates games/desert-run")).toBeVisible();
  }
  await create.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: "Desert Run" })).toBeVisible();
  await expect(page.getByText("No problems found.")).toBeVisible();
  // In its folder, the project is written at once.
  await expect(page.getByText("Unsaved changes")).toBeVisible({ visible: !inFolder });
  await expect(page.locator(".scene-view svg")).toHaveAttribute("data-drawn", "true");

  await importHero(page);
  await placeHero(page);
  if (inFolder) {
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toHaveText("Saved desert-run");
    // Opened again from what is on the disk.
    await page.evaluate(() => {
      window.showDirectoryPicker = async () => {
        const root = await navigator.storage.getDirectory();
        return (await root.getDirectoryHandle("games")).getDirectoryHandle("desert-run");
      };
    });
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

test("starts from a kit, which plays at once", async ({ page, browserName }) => {
  if (browserName === "chromium") await useGamesFolder(page);
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await expect(dialog.locator(".kit li")).toHaveText([
    "Characters",
    "HUD",
    "Items",
    "Platforms",
    "Scenery",
  ]);
  await dialog.getByRole("radio", { name: "Platformer" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("heading", { name: "Top-down" })).toBeVisible();
  if (browserName === "chromium") await dialog.getByRole("button", { name: "Browse" }).click();
  await dialog.getByRole("button", { name: "Create project" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("No problems found.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Characters" })).toBeVisible();
  await expect(page.locator(".scene-view svg")).toHaveAttribute("data-drawn", "true");
  await page.getByRole("button", { name: "Play game" }).click();
  await expect(page.getByRole("dialog").getByRole("status")).toHaveText("Running", {
    timeout: 15_000,
  });
  await page.getByRole("dialog").getByRole("button", { name: "Stop" }).click();
  if (browserName !== "chromium") return;
  // The location stays, and the name just used is taken.
  await page.getByRole("button", { name: "New project" }).click();
  await expect(dialog.getByText("games/my-game already exists")).toBeVisible();
});

test("refuses a name already taken, and gives the next free one", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium picks a folder");
  await useGamesFolder(page, "My-Game");
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  const create = dialog.getByRole("button", { name: "Create project" });
  await dialog.getByRole("button", { name: "Browse" }).click();
  await expect(dialog.getByText("games/my-game already exists")).toBeVisible();
  await expect(create).toBeDisabled();
  await dialog.getByRole("button", { name: "Use my-game-2" }).click();
  await expect(create).toBeEnabled();

  // Another program makes the folder meanwhile.
  await page.evaluate(async () => {
    const games = await (await navigator.storage.getDirectory()).getDirectoryHandle("games");
    await games.getDirectoryHandle("my-game-2", { create: true });
  });
  await create.click();
  await expect(dialog.getByRole("alert")).toContainText("games/my-game-2 already exists");
  await expect(dialog.getByRole("button", { name: "Use my-game-2-2" })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("alert")).toBeEmpty();
});
