import type { Page } from "@playwright/test";
import { download, expect, openZip, sampleZip, test } from "./editor-page.ts";

const LEVEL = "scenes/level-1/level-1.events";
const EVENTS =
  'event k3x9w2a7p1qd "Collect"\n  when Player.collidesWith(Coin)\n  do Coin.destroy()\n';

const place = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Opens the settings of a scene or an object, with the keyboard. */
async function openSettings(page: Page, kind: "scene" | "object", name: string) {
  await page.getByRole("button", { name: `Settings of the ${kind} ${name}` }).press("Enter");
  return page.getByRole("dialog", { name: `${kind === "scene" ? "Scene" : "Object"} ${name}` });
}

test("renames an object, in its events too", async ({ page }) => {
  await openZip(page, sampleZip({ [LEVEL]: EVENTS }));
  const dialog = await openSettings(page, "object", "Coin");
  await dialog.getByLabel("Name", { exact: true }).fill("Player");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog.getByRole("alert")).toContainText('already has the name "Player"');
  await dialog.getByLabel("Name", { exact: true }).fill("Gem");
  await dialog.getByLabel("Name", { exact: true }).press("Enter");
  await expect(dialog).toBeHidden();
  // The row stays, so the browser finds the button that opened the dialog.
  await expect(page.getByRole("button", { name: "Settings of the object Gem" })).toBeFocused();
  await expect(place(page, "Coin")).toBeHidden();
  await expect(page.getByText("No problems found.")).toBeVisible();
  const files = await download(page);
  expect(files.get(LEVEL)?.toString()).toBe(EVENTS.replaceAll("Coin", "Gem"));
  expect(files.has("objects/gem.object.json")).toBe(true);
  expect(files.has("objects/coin.object.json")).toBe(false);
});

test("removes an object after a question, unless events use it", async ({ page }) => {
  await openZip(page, sampleZip({ [LEVEL]: EVENTS.replaceAll("Coin", "Ground") }));
  const used = await openSettings(page, "object", "Ground");
  await used.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(used.getByRole("alert")).toContainText(`${LEVEL} (lines 2, 3)`);
  await used.getByRole("button", { name: "Cancel" }).click();
  await expect(used).toBeHidden();
  await expect(page.getByRole("alert")).toBeEmpty();

  // Being placed when it goes: nothing is placed any more.
  await place(page, "Coin").click();
  const dialog = await openSettings(page, "object", "Coin");
  page.once("dialog", (question) => question.dismiss());
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(dialog).toBeVisible();
  let asked = "";
  page.once("dialog", (question) => {
    asked = question.message();
    return question.accept();
  });
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(asked).toBe('Remove the object "Coin", and its 3 instances? Undo brings it back.');
  await expect(place(page, "Coin")).toBeHidden();
  await expect(page.getByRole("status")).toHaveText("Removed Coin");
  await expect(page.getByRole("status")).toBeFocused();
  await expect(page.locator(".scene-view")).not.toHaveClass(/placing/);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(place(page, "Coin")).toBeVisible();
});

test("changes a scene, makes the game start with it, and removes another", async ({ page }) => {
  await openZip(page, sampleZip());
  const start = await openSettings(page, "scene", "Level 1");
  await expect(start.getByLabel("The game starts with this scene")).toBeDisabled();
  let asked = "";
  page.once("dialog", (question) => {
    asked = question.message();
    return question.dismiss();
  });
  await start.getByRole("button", { name: "Remove", exact: true }).click();
  expect(asked).toContain('The game will start with "Game Over".');
  await start.getByRole("button", { name: "Cancel" }).click();
  await expect(start).toBeHidden();

  const dialog = await openSettings(page, "scene", "Game Over");
  await dialog.getByLabel("Name", { exact: true }).fill("Lost");
  await dialog.getByLabel("Width").fill("500");
  await dialog.getByLabel("The game starts with this scene").check();
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toBeHidden();

  const old = await openSettings(page, "scene", "Level 1");
  page.once("dialog", (question) => question.accept());
  await old.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(old).toBeHidden();
  await expect(page.getByRole("application", { name: "Scene Lost" })).toBeVisible();
  await expect(page.getByText("No problems found.")).toBeVisible();
  const files = await download(page);
  const scenes = [...files.keys()].filter((path) => path.startsWith("scenes/"));
  expect(scenes.sort()).toEqual(["scenes/lost/instances.jsonl", "scenes/lost/scene.json"]);
  expect(JSON.parse(files.get("scenes/lost/scene.json")?.toString() ?? "")).toMatchObject({
    name: "Lost",
    width: 500,
  });
});

test("orders the scenes by hand or with the keyboard, and undoes it", async ({ page }) => {
  await openZip(page, sampleZip());
  const rows = page.locator(".scene-list .row");
  await expect(rows).toHaveText(["1Level 1", "2Game Over"]);
  await rows.nth(1).dragTo(rows.nth(0));
  await expect(rows).toHaveText(["1Game Over", "2Level 1"]);
  const notice = page.locator(".notice");
  await expect(notice).toContainText("Game Over moved to 1: the game now starts with it.");
  await notice.getByRole("button", { name: "Undo" }).click();
  await expect(notice).toBeHidden();
  await expect(rows).toHaveText(["1Level 1", "2Game Over"]);

  await rows.nth(0).press("Alt+ArrowDown");
  await expect(rows).toHaveText(["1Game Over", "2Level 1"]);
  await expect(rows.nth(1)).toBeFocused();
  await expect(page.getByRole("status")).toHaveText("Moved Level 1 to 2");
});

test("keeps a project without a scene, which cannot be played", async ({ page }) => {
  await openZip(page, sampleZip());
  const questions: string[] = [];
  page.on("dialog", (question) => {
    questions.push(question.message());
    return question.accept();
  });
  for (const name of ["Game Over", "Level 1"]) {
    const dialog = await openSettings(page, "scene", name);
    await dialog.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(dialog).toBeHidden();
  }
  expect(questions[1]).toContain("Without a scene, the game cannot be played.");
  await expect(page.getByRole("heading", { name: "This project has no scene" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Play game" })).toBeDisabled();
  await page.getByRole("button", { name: "Create a scene" }).click();
  const dialog = page.getByRole("dialog", { name: "New scene" });
  await dialog.getByLabel("Name").fill("Cave");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("application", { name: "Scene Cave" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Play game" })).toBeEnabled();
});

test("makes a text and a counter, and places one", async ({ page }) => {
  await openZip(page, sampleZip());
  const dialog = page.getByRole("dialog", { name: "New text or counter" });
  await page.getByRole("button", { name: "New text or counter" }).click();
  await dialog.getByLabel("Name", { exact: true }).fill("Title");
  await dialog.getByLabel("Text to show").fill("You lost");
  await dialog.getByLabel("Font size, in pixels").fill("32");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "New text or counter" }).click();
  await dialog.getByLabel("Type").selectOption("fennec.counter");
  await dialog.getByLabel("Name", { exact: true }).fill("Lives");
  // Typed key by key: "-" alone is not a number yet.
  await dialog.getByLabel("Starting number").fill("");
  await dialog.getByLabel("Starting number").pressSequentially("-2.5");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden();

  await place(page, "Title").click();
  await page.locator(".scene-view").press("Enter");
  await expect(page.locator(".scene-info p").first()).toContainText("Title at");
  const files = await download(page);
  const properties = (name: string) =>
    JSON.parse(files.get(`objects/${name}.object.json`)?.toString() ?? "").properties;
  expect(properties("title")).toEqual({ color: "#ffffff", size: 32, text: "You lost" });
  expect(properties("lives")).toEqual({ color: "#ffffff", size: 16, value: -2.5 });
});
