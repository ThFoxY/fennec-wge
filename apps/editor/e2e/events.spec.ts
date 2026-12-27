import type { Page } from "@playwright/test";
import { download, expect, openZip, sampleZip, test } from "./editor-page.ts";

const LEVEL = "scenes/level-1/level-1.events";
const EVENTS = `# About the level.

# Takes the coins.
event k3x9w2a7p1qd "Collect"
  when Player.collidesWith(Coin)
  or Player.lives > 10
  when not Player.hasKey
  do Coin.destroy()
  # Counts.
  do Player.lives += 1

event q8m2c5v0b7ne "Start"
  when Scene.justStarted()
  do Player.playAnimation("run")
`;

const row = (page: Page, text: string) =>
  page.locator("[data-path]").filter({ hasText: text }).first();
const rows = (page: Page) => page.locator("[data-path]").allTextContents();
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function openEvents(page: Page, changes: Record<string, string> = {}) {
  await openZip(page, sampleZip(changes));
  await button(page, "Events").click();
}

/** The text of a saved sheet, with its new IDs written the same. */
async function saved(page: Page, path = LEVEL) {
  await expect(page.getByText("No problems found.")).toBeVisible();
  const text = (await download(page)).get(path)?.toString();
  return text?.replace(/event [0-9a-z]{12}/g, "event ID");
}

test("makes an event with menus only", async ({ page }) => {
  await openEvents(page, { [LEVEL]: "" });
  await expect(page.getByText("No event yet.")).toBeVisible();
  await button(page, "New event").click();
  await expect(row(page, "Event")).toBeFocused();
  await page.keyboard.press("Enter");
  const settings = page.getByRole("dialog", { name: "Event" });
  await settings.getByRole("textbox").fill("Jump");
  await settings.getByRole("button", { name: "Apply" }).click();
  await expect(row(page, "Jump")).toBeFocused();

  const condition = page.getByRole("dialog", { name: "New condition" });
  await button(page, "Add condition to Jump").click();
  await condition.getByLabel("What to test").selectOption("Keyboard");
  await condition
    .getByRole("combobox", { name: "Condition", exact: true })
    .selectOption("keyPressedByPosition");
  const choose = condition.getByRole("button", { name: "Choose by pressing a key" });
  // Space is a key to choose, and a key that acts on the button.
  await choose.press("Space");
  await page.keyboard.press("Space");
  await expect(condition.getByLabel("code", { exact: true })).toHaveValue("Space");
  await choose.click();
  await page.keyboard.press("ArrowUp");
  await expect(condition.getByLabel("code", { exact: true })).toHaveValue("ArrowUp");
  await condition.getByRole("button", { name: "Add" }).click();
  await expect(row(page, "keyPressedByPosition")).toBeFocused();

  await button(page, "Add condition to Jump").click();
  await condition.getByLabel("Joined to the condition above with").selectOption("or");
  await condition.getByLabel("What to test").selectOption("Compare values");
  await condition.getByLabel("Variable or value").selectOption("Player.x()");
  await condition.getByRole("button", { name: "Insert in the calculation" }).click();
  await expect(condition.getByLabel("Value", { exact: true })).toHaveValue("Player.x()");
  await condition.getByLabel("Comparison").selectOption("is at least");
  await condition.getByLabel("Compared with").fill("100 + 20");
  await condition.getByLabel("Not: true when this is false").check();
  await condition.getByRole("button", { name: "Add" }).click();
  await expect(condition).toBeHidden();

  const action = page.getByRole("dialog", { name: "New action" });
  await button(page, "Add action to Jump").click();
  await action.getByLabel("What acts").selectOption("Player");
  await action.getByRole("combobox", { name: "Action", exact: true }).selectOption("playAnimation");
  await action.getByRole("combobox", { name: "name", exact: true }).selectOption("run");
  await action.getByRole("button", { name: "Add" }).click();
  await expect(action).toBeHidden();
  await button(page, "Add action to Jump").click();
  await action.getByLabel("What acts").selectOption("Change a variable");
  await action
    .getByRole("combobox", { name: "Variable", exact: true })
    .selectOption("Player.lives");
  await action.getByRole("combobox", { name: "Change", exact: true }).selectOption("goes down by");
  await action.getByLabel("Value", { exact: true }).fill("2");
  await expect(action.locator("code")).toHaveText("do Player.lives -= 2");
  await action.getByLabel("Value", { exact: true }).press("Enter");
  await expect(action).toBeHidden();

  expect(await saved(page)).toBe(`event ID "Jump"
  when Keyboard.keyPressedByPosition("ArrowUp")
  or not Player.x() >= 100 + 20
  do Player.playAnimation("run")
  do Player.lives -= 2
`);
});

test("changes a line with menus or as text, and refuses a mistake", async ({ page }) => {
  await openEvents(page, { [LEVEL]: EVENTS });
  await row(page, 'Player.playAnimation("run")').dblclick();
  const dialog = page.getByRole("dialog", { name: "Action" });
  await dialog.getByRole("combobox", { name: "name", exact: true }).selectOption("idle");
  await dialog.getByRole("button", { name: "Edit as text" }).click();
  const text = dialog.getByLabel("Text of the line");
  await expect(text).toHaveValue('do Player.playAnimation("idle")');
  await text.fill('do Player.playAnimation("fly")');
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog.getByRole("alert")).toContainText('must be one of "idle", "run"');
  await text.fill("do Player.");
  await dialog.getByRole("button", { name: "Edit with menus" }).click();
  await expect(dialog.getByRole("alert")).not.toBeEmpty();
  await text.fill("do Player.moveBy(1, Player.lives * 2)");
  await dialog.getByRole("button", { name: "Edit with menus" }).click();
  await expect(dialog.getByLabel("y", { exact: true })).toHaveValue("Player.lives * 2");
  await dialog.getByLabel("x", { exact: true }).fill("-3");
  await dialog.getByLabel("y", { exact: true }).press("Home");
  await dialog.getByLabel("Variable or value").selectOption("abs()");
  await dialog.getByRole("button", { name: "Insert in the calculation" }).click();
  await page.keyboard.type("4");
  await expect(dialog.getByLabel("y", { exact: true })).toHaveValue("abs(4)Player.lives * 2");
  await dialog.getByLabel("y", { exact: true }).fill("Player.lives * 2");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toBeHidden();
  await expect(row(page, "Player.moveBy(-3, Player.lives * 2)")).toBeFocused();
  const expected = EVENTS.replace('playAnimation("run")', "moveBy(-3, Player.lives * 2)");
  expect(await saved(page)).toBe(expected.replace(/event [0-9a-z]{12}/g, "event ID"));
});

test("works with the keyboard, and undoes", async ({ page }) => {
  await openEvents(page, { [LEVEL]: EVENTS });
  await row(page, "Collect").focus();
  await page.keyboard.press("ArrowDown");
  await expect(row(page, "Player.collidesWith(Coin)")).toBeFocused();
  await page.keyboard.press("Alt+ArrowDown");
  await expect(row(page, "Player.collidesWith(Coin)")).toBeFocused();
  expect((await rows(page)).slice(2, 6)).toEqual([
    "Collect",
    "not Player.hasKey",
    "Player.collidesWith(Coin)",
    "or Player.lives > 10",
  ]);
  await page.keyboard.press("Delete");
  await expect(row(page, "Player.collidesWith(Coin)")).toHaveCount(0);
  await expect(row(page, "Player.lives > 10")).toHaveText("Player.lives > 10");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  expect((await rows(page)).slice(2, 5)).toEqual([
    "Collect",
    "Player.collidesWith(Coin)",
    "or Player.lives > 10",
  ]);
  await expect(page.getByText("Unsaved changes")).toBeHidden();
  // Undo with its button leaves nothing selected: another item may have the same place.
  await row(page, "Collect").click();
  await button(page, "New event").click();
  await button(page, "Undo").click();
  await expect(button(page, "Remove")).toBeDisabled();
  // The keys work after a click too.
  await row(page, "Start").click();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(row(page, "Start")).toBeFocused();
  expect((await rows(page)).slice(0, 2)).toEqual(["# About the level.", "Start"]);
});

test("comments, copies, disables and loops events", async ({ page }) => {
  await openEvents(page, { [LEVEL]: EVENTS });
  await row(page, "Start").click();
  await button(page, "Comment").click();
  const comment = page.getByRole("dialog", { name: "Comment" });
  await comment.getByRole("textbox").fill("Once.\nAt the start.");
  await comment.getByRole("button", { name: "Apply" }).click();
  await expect(page.locator(".event-name", { hasText: "Start" })).toBeFocused();
  await button(page, "Duplicate").click();
  await expect(page.locator(".event-name", { hasText: "Start" }).nth(1)).toBeFocused();
  await button(page, "Edit").click();
  const settings = page.getByRole("dialog", { name: "Event" });
  await settings.getByRole("textbox").fill("Later");
  await settings.getByLabel("Runs").selectOption("Coin");
  await settings.getByLabel(/^Disabled/).check();
  await settings.getByRole("button", { name: "Apply" }).click();
  await expect(row(page, "Later (disabled)")).toBeFocused();
  await button(page, "New event inside").click();
  await expect(settings).toBeHidden();
  const all = EVENTS.replace("event q8m", "# Once.\n# At the start.\nevent q8m");
  const copy = `
# Once.
# At the start.
disabled event ID "Later"
  for each Coin
  when Scene.justStarted()
  do Player.playAnimation("run")

  event ID
`;
  expect(await saved(page)).toBe(all.replace(/event [0-9a-z]{12}/g, "event ID") + copy);
});

test("makes a function every scene can call, and calls it", async ({ page }) => {
  await openEvents(page, { [LEVEL]: EVENTS });
  await button(page, "Shared functions").click();
  await button(page, "New function").click();
  const dialog = page.getByRole("dialog", { name: "New function" });
  await dialog.getByRole("textbox").fill("heal(points number)");
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Expected : and a type");
  await dialog.getByRole("textbox").fill("heal(points: number, why: string)");
  await dialog.getByRole("button", { name: "Add" }).click();
  await button(page, "Add action to heal").click();
  const action = page.getByRole("dialog", { name: "New action" });
  await action.getByLabel("What acts").selectOption("Change a variable");
  await action
    .getByRole("combobox", { name: "Variable", exact: true })
    .selectOption("Player.lives");
  await action.getByRole("combobox", { name: "Change", exact: true }).selectOption("grows by");
  await action.getByLabel("Variable or value").selectOption("points");
  await action.getByRole("button", { name: "Insert in the calculation" }).click();
  await action.getByRole("button", { name: "Add" }).click();
  await expect(row(page, "Player.lives += points")).toBeFocused();

  await button(page, "Events").click();
  await button(page, "Add action to Start").click();
  await action.getByLabel("What acts").selectOption("Call a function");
  await action.getByLabel("points", { exact: true }).fill("5");
  await action.getByLabel("why", { exact: true }).fill('The "start"');
  await action.getByRole("button", { name: "Add" }).click();
  await expect(row(page, 'heal(5, "The \\"start\\"")')).toBeFocused();

  // What events call cannot go.
  await button(page, "Shared functions").click();
  await row(page, "function heal").focus();
  await page.keyboard.press("Delete");
  await expect(page.getByRole("alert")).toContainText('There is no function named "heal"');
  expect(await saved(page, "functions.events")).toBe(
    "function heal(points: number, why: string)\n  do Player.lives += points\n",
  );
});

test("says when it does not show every line", async ({ page }) => {
  await openEvents(page, { [LEVEL]: `${EVENTS}  oops\n` });
  await expect(page.getByText("Lines with a mistake are not shown here")).toBeVisible();
  await row(page, "Start").focus();
  await page.keyboard.press("Delete");
  await expect(page.getByRole("alert")).toContainText("Fix the errors of the project first");
});
