import type { Page } from "@playwright/test";
import { sampleFiles } from "../src/project-files.fixture.ts";
import { download, expect, openZip, sampleZip, test } from "./editor-page.ts";

const INSTANCES = "scenes/level-1/instances.jsonl";

const view = (page: Page) => page.getByRole("application", { name: "Scene Level 1" });
const instances = (page: Page) => page.getByRole("listbox", { name: /^Instances of/ });
const info = (page: Page) => page.locator(".scene-info p").first();

/** Where the selected instance is, as the editor says it. */
async function place(page: Page) {
  const text = await info(page).textContent();
  const [, name, x, y] = /^(.+) at (-?[\d.]+), (-?[\d.]+)$/.exec(text ?? "") ?? [];
  return { name, x: Number(x), y: Number(y) };
}

test.beforeEach(async ({ page }) => {
  await openZip(page, sampleZip());
  await expect(view(page)).toBeVisible();
});

test("draws the scene with the game's renderer", async ({ page }) => {
  await expect(view(page).locator("svg")).toHaveAttribute("data-drawn", "true");
  await expect(view(page).locator("canvas")).toHaveCount(1);
  await page.getByRole("button", { name: "Game Over" }).click();
  await expect(page.getByRole("application", { name: "Scene Game Over" })).toBeVisible();
  await expect(page.locator(".scene-view svg")).toHaveAttribute("data-drawn", "true");
});

test("builds a level with the pointer and saves only what changed", async ({ page }) => {
  await page.getByRole("button", { name: "Coin" }).click();
  // Without a grid, the object is centered on the pointer.
  await view(page).click({ position: { x: 200, y: 200 } });
  const placed = await place(page);
  expect(placed.name).toBe("Coin");
  await view(page).press("Escape");

  // Drags it by its center, on a grid.
  await page.getByLabel("Grid").fill("16");
  const box = await view(page).boundingBox();
  if (box === null) throw new Error("the scene is not shown");
  await page.mouse.move(box.x + 200, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 300, box.y + 200, { steps: 4 });
  await page.mouse.up();
  const moved = await place(page);
  expect(moved.x).toBeGreaterThan(placed.x);
  expect([moved.x % 16, moved.y % 16]).toEqual([0, 0]);

  await page.getByRole("button", { name: "Undo" }).click();
  expect(await place(page)).toEqual(placed);
  await page.getByRole("button", { name: "Redo" }).click();
  expect(await place(page)).toEqual(moved);

  const saved = await download(page);
  for (const [path, bytes] of sampleFiles()) {
    if (path !== INSTANCES) expect(saved.get(path)?.equals(bytes), path).toBe(true);
  }
  const before = Buffer.from(sampleFiles().get(INSTANCES) ?? [])
    .toString()
    .split("\n");
  const added = (saved.get(INSTANCES)?.toString() ?? "")
    .split("\n")
    .filter((line) => !before.includes(line));
  expect(added.length).toBe(1);
  expect(JSON.parse(added[0] ?? "")).toMatchObject({ x: moved.x, y: moved.y });

  // Saving keeps the edits: they can still be undone.
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await place(page)).toEqual(placed);
  await expect(page.getByText("Unsaved changes")).toBeVisible();
});

test("builds a level with the keyboard alone", async ({ page }) => {
  await page.getByRole("button", { name: "Coin" }).press("Enter");
  await view(page).press("Enter");
  const placed = await place(page);
  expect(placed.name).toBe("Coin");
  // Held down: several moves, one edit.
  await page.keyboard.down("ArrowRight");
  await page.keyboard.down("ArrowRight");
  await page.keyboard.up("ArrowRight");
  await expect(info(page)).toHaveText(`Coin at ${placed.x + 2}, ${placed.y}`);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(info(page)).toHaveText(`Coin at ${placed.x}, ${placed.y}`);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(info(page)).toHaveText(`Coin at ${placed.x + 2}, ${placed.y}`);

  const count = await instances(page).getByRole("option").count();
  await page.keyboard.press("Delete");
  await expect(instances(page).getByRole("option")).toHaveCount(count - 1);
  await expect(info(page)).toHaveText("Nothing selected");

  // The list selects what the keyboard cannot point at.
  await instances(page).focus();
  await instances(page).selectOption({ index: 0 });
  await expect(info(page)).toContainText(" at ");
});

test("selects several instances, and moves the view", async ({ page }) => {
  const zoom = page.locator(".scene-tools span").first();
  const before = await zoom.textContent();
  await view(page).hover();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -200);
  await page.keyboard.up("Control");
  await expect(zoom).not.toHaveText(before ?? "");
  await page.getByRole("button", { name: "Show all" }).click();
  await expect(zoom).toHaveText(before ?? "");

  await page.getByRole("button", { name: "Coin" }).click();
  await view(page).click({ position: { x: 150, y: 150 } });
  await view(page).click({ position: { x: 300, y: 150 } });
  await view(page).press("Escape");
  await view(page).click({ position: { x: 150, y: 150 }, modifiers: ["Shift"] });
  await expect(info(page)).toHaveText("2 instances selected");
  await view(page).click({ position: { x: 10, y: 10 } });
  await expect(info(page)).toHaveText("Nothing selected");
});

test("changes the layers", async ({ page }) => {
  const names = () => page.locator(".layers li").allInnerTexts();
  expect(await names()).toEqual(["HUD", "Main", "Background"]);
  await page.getByRole("button", { name: "Add layer" }).click();
  await expect(page.getByRole("radio", { name: "Layer 4" })).toBeChecked();
  const name = page.getByLabel("Layer name");
  await name.fill("Main");
  await name.press("Enter");
  await expect(page.getByRole("alert")).toContainText('already has a layer named "Main"');
  await expect(name).toHaveValue("Layer 4");
  await name.fill("Front");
  await name.press("Enter");
  await expect(page.getByRole("alert")).toBeEmpty();
  await page.getByRole("button", { name: "Backward" }).click();
  expect(await names()).toEqual(["HUD", "Front", "Main", "Background"]);
  await page.getByRole("radio", { name: "Main" }).check();
  const count = await instances(page).getByRole("option").count();
  expect(count).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Remove layer" }).click();
  expect(await names()).toEqual(["HUD", "Front", "Background"]);
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("radio", { name: "Main" }).check();
  await expect(instances(page).getByRole("option")).toHaveCount(count);
});
