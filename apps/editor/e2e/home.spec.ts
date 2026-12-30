import type { Page } from "@playwright/test";
import { sampleFiles } from "../src/project-files.fixture.ts";
import { download, expect, openZip, sampleZip, test } from "./editor-page.ts";

const SHEET = Buffer.from(sampleFiles().get("assets/sprites/fennec.png") ?? []);

/** Makes a folder of the browser's private disk the one the system's window gives. */
const pickFolder = (page: Page, path: string) =>
  page.evaluate(async (names) => {
    let folder = await navigator.storage.getDirectory();
    for (const name of names) folder = await folder.getDirectoryHandle(name, { create: true });
    window.showDirectoryPicker = async () => folder;
  }, path.split("/"));

/** Creates a project from the Platformer kit in the folder `games`. */
async function createProject(page: Page, name: string) {
  await pickFolder(page, "games");
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Name of the game").fill(name);
  const browse = dialog.getByRole("button", { name: "Browse" });
  if (await browse.isVisible()) await browse.click();
  await dialog.getByRole("button", { name: "Create project" }).click();
  await expect(dialog).toBeHidden();
}

const goHome = (page: Page) => page.getByRole("button", { name: "All projects" }).click();
const project = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });

test("lists a zip, and asks for its file again", async ({ page }) => {
  await openZip(page, sampleZip());
  await expect(page.getByText("No problems found.")).toBeVisible();
  await goHome(page);
  const line = page.getByRole("list", { name: "Recent" }).getByRole("listitem");
  await expect(line).toContainText("my-game.zip");
  await page.reload();
  const choosing = page.waitForEvent("filechooser");
  await line.getByRole("button", { name: /my-game\.zip/ }).click();
  await (await choosing).setFiles(sampleZip());
  await expect(page.getByText("No problems found.")).toBeVisible();
  await page.getByRole("button", { name: "New scene" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Cave");
  await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
  await download(page);
  await goHome(page);
  // Saving took a picture of the scene.
  await expect(line.locator("img").first()).toBeVisible();
  // The menu has the focus as soon as it opens, or a key pressed at once would be lost.
  const focused = await line
    .getByRole("button", { name: /^More actions/ })
    .evaluate((button: HTMLElement) => {
      button.click();
      return document.activeElement?.textContent.trim();
    });
  expect(focused).toBe("Pin to the top");
  await expect(page.getByRole("menuitem")).toHaveText(["Pin to the top", "Remove from the list"]);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Create or open a project to start")).toBeVisible();
});

test("asks before leaving a project with unsaved changes", async ({ page }) => {
  await openZip(page, sampleZip());
  await page.getByRole("button", { name: "New scene" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Cave");
  await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
  page.once("dialog", (dialog) => dialog.dismiss());
  await goHome(page);
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await goHome(page);
  await expect(page.getByRole("heading", { name: "Projects", exact: true })).toBeVisible();
});

test.describe("with folders", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "only Chromium opens folders");

  test("pins, sorts and searches projects, and opens one again", async ({ page }) => {
    await createProject(page, "Desert Run");
    await goHome(page);
    await createProject(page, "Cliff Climber");
    await goHome(page);
    const names = page.locator(".projects strong");
    await expect(names).toHaveText(["Cliff Climber", "Desert Run"]);
    await page.getByRole("button", { name: "Pin to the top: Desert Run" }).click();
    await expect(names).toHaveText(["Desert Run", "Cliff Climber"]);
    await page.getByRole("button", { name: "Grid", exact: true }).click();
    await page.reload();
    await expect(page.locator(".projects.grid")).toHaveCount(2);
    await page.getByLabel("Search projects").fill("cliff");
    await expect(names).toHaveText(["Cliff Climber"]);
    await page.locator(".projects .open").click();
    await expect(page.getByRole("heading", { name: "Cliff Climber" })).toBeVisible();
    await expect(page.getByText("No problems found.")).toBeVisible();
  });

  test("chooses the picture of a project, then removes it", async ({ page }) => {
    await createProject(page, "Desert Run");
    await goHome(page);
    const line = project(page, "Desert Run");
    await line.getByRole("button", { name: /^More actions/ }).click();
    await page.getByRole("menuitem", { name: "Change the picture…" }).click();
    const dialog = page.getByRole("dialog", { name: "Picture of the project" });
    const input = dialog.getByLabel(/Drop a picture here/);
    await input.setInputFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from("no") });
    await expect(dialog.getByRole("alert")).toHaveText("a.png is not a PNG, JPEG or WebP image");
    await input.setInputFiles({ name: "Cover.png", mimeType: "image/png", buffer: SHEET });
    await expect(dialog.getByLabel("Take a picture of the scene when I save")).toBeDisabled();
    await dialog.getByRole("button", { name: "Use this picture" }).click();
    await expect(dialog).toBeHidden();
    await line.locator(".open").click();
    await expect(page.getByRole("button", { name: "assets/cover.png", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
    await goHome(page);
    await line.getByRole("button", { name: /^More actions/ }).click();
    await page.getByRole("menuitem", { name: "Remove the picture" }).click();
    await line.getByRole("button", { name: /^More actions/ }).click();
    await expect(page.getByRole("menuitem", { name: "Change the picture…" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Remove the picture" })).toBeHidden();
  });

  test("finds a project whose folder moved, and no other", async ({ page }) => {
    await createProject(page, "Cliff Climber");
    await goHome(page);
    await createProject(page, "Desert Run");
    await goHome(page);
    await page.evaluate(async () => {
      const games = await (await navigator.storage.getDirectory()).getDirectoryHandle("games");
      // Browsers cannot move a folder: it is copied, then removed.
      const copy = async (from: FileSystemDirectoryHandle, to: FileSystemDirectoryHandle) => {
        for await (const entry of (
          from as unknown as { values(): AsyncIterable<FileSystemHandle> }
        ).values()) {
          if (entry.kind === "directory") {
            await copy(
              entry as FileSystemDirectoryHandle,
              await to.getDirectoryHandle(entry.name, { create: true }),
            );
          } else {
            const file = await (
              await to.getFileHandle(entry.name, { create: true })
            ).createWritable();
            await file.write(await (entry as FileSystemFileHandle).getFile());
            await file.close();
          }
        }
      };
      await copy(
        await games.getDirectoryHandle("desert-run"),
        await games.getDirectoryHandle("moved", { create: true }),
      );
      await games.removeEntry("desert-run", { recursive: true });
    });
    const line = project(page, "Desert Run");
    await line.locator(".open").click();
    await expect(page.getByRole("alert")).toContainText("is not there anymore");
    await expect(line).toContainText("Folder not found");
    const look = line.getByRole("button", { name: "Look for the folder of Desert Run" });
    await pickFolder(page, "games/cliff-climber");
    await look.click();
    await expect(page.getByRole("alert")).toContainText("holds another project");
    await pickFolder(page, "games/moved");
    await look.click();
    await expect(page.getByRole("heading", { name: "Desert Run" })).toBeVisible();
    await goHome(page);
    await expect(line).toContainText("moved");
    await expect(line).not.toContainText("Folder not found");
  });
});
