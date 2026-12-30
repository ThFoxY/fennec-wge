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

/** A row of the sheet, by its sentence: the panel of the event selected has the same ones. */
const row = (page: Page, text: string) =>
  page.locator(".event-list [data-path]").filter({ hasText: text }).first();
const rows = async (page: Page) =>
  (await page.locator(".event-list [data-path]").allTextContents()).map((text) =>
    text.trim().replace(/\s+/g, " "),
  );
/** The words that join the conditions of the sheet. */
const words = (page: Page) =>
  page
    .locator(".event-list select.word")
    .evaluateAll((all) => all.map((word) => (word as HTMLSelectElement).value));
const panel = (page: Page) => page.getByRole("complementary", { name: "Selected event" });
/** The actions of the event selected, from first to last. */
const order = (page: Page) => panel(page).getByRole("listitem");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function openEvents(page: Page, changes: Record<string, string>, layout = "List") {
  await openZip(page, sampleZip(changes));
  await button(page, "Events").click();
  await button(page, layout).click();
}

/** The text of a saved sheet, with its new IDs written the same. */
async function saved(page: Page, path = LEVEL) {
  await expect(page.getByText("No problems found.")).toBeVisible();
  const text = (await download(page)).get(path)?.toString();
  return text?.replace(/(event|section) [0-9a-z]{12}/g, "$1 ID");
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
  await button(page, "Add condition to Event 1: Jump").click();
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
  await expect(row(page, "Key ArrowUp was just pressed")).toBeFocused();

  await button(page, "Add condition to Event 1: Jump").click();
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
  await button(page, "Add action to Event 1: Jump").click();
  await action.getByLabel("What acts").selectOption("Player");
  await action.getByRole("combobox", { name: "Action", exact: true }).selectOption("playAnimation");
  await action.getByRole("combobox", { name: "name", exact: true }).selectOption("run");
  await action.getByRole("button", { name: "Add" }).click();
  await expect(action).toBeHidden();
  await button(page, "Add action to Event 1: Jump").click();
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
  await row(page, "Player plays run").dblclick({ position: { x: 4, y: 4 } });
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
  await expect(row(page, "Player moves by -3, Player.lives * 2")).toBeFocused();
  const expected = EVENTS.replace('playAnimation("run")', "moveBy(-3, Player.lives * 2)");
  expect(await saved(page)).toBe(expected.replace(/event [0-9a-z]{12}/g, "event ID"));
});

test("works with the keyboard, and undoes", async ({ page }) => {
  await openEvents(page, { [LEVEL]: EVENTS });
  await row(page, "Collect").focus();
  await page.keyboard.press("ArrowDown");
  await expect(row(page, "Player touches Coin")).toBeFocused();
  await page.keyboard.press("Alt+ArrowDown");
  await expect(row(page, "Player touches Coin")).toBeFocused();
  expect((await rows(page)).slice(2, 6)).toEqual([
    "1Event 1: Collect",
    "not Player variable hasKey is true",
    "Player touches Coin",
    "Player variable lives is more than 10",
  ]);
  expect(await words(page)).toEqual(["and", "or"]);
  await page.keyboard.press("Delete");
  await expect(row(page, "Player touches Coin")).toHaveCount(0);
  expect(await words(page)).toEqual(["and"]);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  expect((await rows(page)).slice(2, 5)).toEqual([
    "1Event 1: Collect",
    "Player touches Coin",
    "Player variable lives is more than 10",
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
  expect((await rows(page)).slice(0, 2)).toEqual(["About the level.", "1Event 1: Start"]);
});

test("comments, copies, disables and loops events", async ({ page }) => {
  await openEvents(page, { [LEVEL]: EVENTS });
  await row(page, "Start").click();
  await button(page, "Comment").click();
  const comment = page.getByRole("dialog", { name: "Comment" });
  await comment.getByLabel("Text, empty to remove the comment").fill("Once.\nAt the start.");
  await comment.getByRole("button", { name: "Apply" }).click();
  await expect(page.locator(".event-number", { hasText: "Start" })).toBeFocused();
  await button(page, "Duplicate").click();
  await expect(page.locator(".event-number", { hasText: "Start" }).nth(1)).toBeFocused();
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
  await button(page, "Functions").click();
  await button(page, "New function").click();
  const dialog = page.getByRole("dialog", { name: "New function" });
  await dialog.getByRole("textbox").fill("heal(points number)");
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Expected : and a type");
  await dialog.getByRole("textbox").fill("heal(points: number, why: string)");
  await dialog.getByRole("button", { name: "Add" }).click();
  await button(page, "Add action to Function heal").click();
  const action = page.getByRole("dialog", { name: "New action" });
  await action.getByLabel("What acts").selectOption("Change a variable");
  await action
    .getByRole("combobox", { name: "Variable", exact: true })
    .selectOption("Player.lives");
  await action.getByRole("combobox", { name: "Change", exact: true }).selectOption("grows by");
  await action.getByLabel("Variable or value").selectOption("points");
  await action.getByRole("button", { name: "Insert in the calculation" }).click();
  await action.getByRole("button", { name: "Add" }).click();
  await expect(row(page, "Player variable lives grows by points")).toBeFocused();

  await button(page, "Events").click();
  await button(page, "Add action to Event 2: Start").click();
  await action.getByLabel("What acts").selectOption("Call a function");
  await action.getByLabel("points", { exact: true }).fill("5");
  await action.getByLabel("why", { exact: true }).fill('The "start"');
  await action.getByRole("button", { name: "Add" }).click();
  await expect(row(page, 'Call heal with 5 The "start"')).toBeFocused();

  // What events call cannot go.
  await button(page, "Functions").click();
  await row(page, "Function heal").focus();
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

test("shows a grid, and adds an action from an empty cell", async ({ page }) => {
  await openEvents(page, { [LEVEL]: EVENTS }, "Grid");
  const cell = (name: string | RegExp) =>
    page.locator(".event-list").getByRole("button", { name, exact: true });
  await expect(page.locator(".event-column")).toHaveText([
    "Variables",
    "Functions",
    "Coin",
    "Ground",
    "Player",
    "ScoreDisplay",
  ]);
  await expect(cell("Coin is destroyed")).toHaveText("");
  await cell("Player variable lives grows by 1").focus();
  await expect(panel(page).getByRole("heading", { name: "Collect" })).toBeVisible();
  await expect(order(page)).toHaveText([
    "Coin is destroyed",
    /Counts\.\s*Player variable lives grows by 1/,
  ]);

  // In the row of the event, under the column of the variables.
  const empty = page.locator(".event-cells").first();
  await empty.click({ position: { x: 20, y: 10 } });
  const action = page.getByRole("dialog", { name: "New action" });
  await expect(action.getByLabel("What acts")).toHaveValue("#assignment");
  await action
    .getByRole("combobox", { name: "Variable", exact: true })
    .selectOption("Player.lives");
  await action.getByLabel("Value", { exact: true }).fill("3");
  await action.getByRole("button", { name: "Add" }).click();
  // Two actions of one object share a cell, which says how many: the panel has their order.
  const both = cell(/^2 actions: /);
  await expect(both).toHaveText("2");
  await expect(order(page).nth(2).locator("[data-path]")).toBeFocused();
  await both.dblclick();
  await expect(order(page).nth(1).locator(".line")).toBeFocused();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(order(page).nth(0).locator(".line")).toBeFocused();
  // Drags the last action before the others.
  await order(page).nth(2).locator(".icon").first().dragTo(order(page).nth(0));
  await expect(order(page).nth(0)).toHaveText("Player variable lives becomes 3");
  expect(await saved(page)).toBe(
    EVENTS.replace(/event [0-9a-z]{12}/g, "event ID").replace(
      "  do Coin.destroy()\n  # Counts.\n  do Player.lives += 1\n",
      "  do Player.lives = 3\n  # Counts.\n  do Player.lives += 1\n  do Coin.destroy()\n",
    ),
  );
});

test("changes a value in its place", async ({ page }) => {
  await openEvents(page, { [LEVEL]: EVENTS }, "Grid");
  const value = page.locator(".event-list").getByRole("textbox", { name: "Value" });
  await page.locator(".event-list [data-field]", { hasText: "10" }).dblclick();
  await expect(value).toBeFocused();
  await value.fill("20 +");
  await value.press("Enter");
  // Refused: what was written stays.
  await expect(page.getByRole("alert")).not.toBeEmpty();
  await expect(value).toHaveValue("20 +");
  await value.fill("20 + 1");
  await value.press("Enter");
  await expect(row(page, "lives is more than 20 + 1")).toBeFocused();
  await page.keyboard.press("F2");
  await value.fill("5");
  await page.keyboard.press("Escape");
  await expect(row(page, "lives is more than 20 + 1")).toBeFocused();
  // The name of an animation has a menu, and leaving a field keeps what it has.
  await button(page, "List").click();
  await row(page, "Player plays run").focus();
  await page.keyboard.press("F2");
  await page.locator(".event-list").getByRole("combobox", { name: "name" }).selectOption("idle");
  await button(page, "Text").click();
  await expect(page.locator(".event-text")).toContainText('do Player.playAnimation("idle")');
  expect(await saved(page)).toBe(
    EVENTS.replace(/event [0-9a-z]{12}/g, "event ID")
      .replace("lives > 10", "lives > 20 + 1")
      .replace('"run"', '"idle"'),
  );
});

test("starts an event with its first condition, and keeps the view for each scene", async ({
  page,
}) => {
  await openEvents(page, { [LEVEL]: "" });
  await button(page, "New condition").click();
  const condition = page.getByRole("dialog", { name: "New condition" });
  await condition.getByLabel("What to test").selectOption("Scene");
  await condition
    .getByRole("combobox", { name: "Condition", exact: true })
    .selectOption("justStarted");
  await condition.getByLabel("Name of the event, if you want one").fill("Begin");
  await condition.getByRole("button", { name: "Add" }).click();
  await expect(row(page, "Event 1: Begin")).toBeFocused();
  await button(page, "Functions").click();
  await expect(button(page, "List")).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "New condition")).toBeHidden();
  expect(await saved(page)).toBe('event ID "Begin"\n  when Scene.justStarted()\n');
});

/** What the first test of sections makes, and the second one starts from. */
const SECTIONS = `section ID "Coins" icon gem colors #6b5430 #f4f2ea
  # [#3f5a3f #f4f2ea] Worth 10.

  # Takes the coins.
  event ID "Collect"
    when Player.collidesWith(Coin)
    or Player.lives > 10
    when not Player.hasKey
    do Coin.destroy()
    # Counts.
    do Player.lives += 1

  event ID "Start"
    when Scene.justStarted()
    do Player.playAnimation("run")
`;

test("groups events in sections, and colors them", async ({ page }) => {
  await openEvents(page, { [LEVEL]: EVENTS }, "Grid");
  const bar = page.locator(".event-section");
  await button(page, "New section").click();
  const dialog = page.getByRole("dialog", { name: "New section" });
  await dialog.getByLabel("Name").fill("Coins");
  await dialog.getByTitle("gem", { exact: true }).click();
  await expect(dialog.getByRole("radio", { name: "Sand" })).toBeDisabled();
  await dialog.getByTitle("Brown", { exact: true }).click();
  await dialog.getByTitle("Sand", { exact: true }).click();
  await expect(dialog.getByRole("status")).toBeHidden();
  await dialog.getByLabel("Text color: another color").fill("#6b5431");
  await expect(dialog.getByRole("status")).toContainText("too close");
  await dialog.getByTitle("Ivory", { exact: true }).click();
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(row(page, "Section Coins")).toBeFocused();
  await expect(bar).toContainText("0 events");

  // By dragging, by the dialog of the event, and from the menu, which a right click opens too.
  await page.locator(".event", { hasText: "Collect" }).hover();
  await page.locator(".event", { hasText: "Collect" }).locator(".grip").dragTo(bar);
  await expect(bar).toContainText("1 event");
  await page.locator(".event-number", { hasText: "Start" }).dblclick();
  await page.getByRole("combobox", { name: "Section", exact: true }).selectOption("Coins");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(bar).toContainText("2 events");
  await bar.click({ button: "right", position: { x: 500, y: 10 } });
  await page.getByRole("menuitem", { name: "Comment in this section" }).click();
  const comment = page.getByRole("dialog", { name: "New comment" });
  await comment.getByLabel("Text", { exact: true }).fill("Worth 10.");
  await comment.getByTitle("Green", { exact: true }).click();
  await comment.getByRole("button", { name: "Add" }).click();
  await expect(row(page, "Worth 10.")).toBeFocused();
  expect(await saved(page)).toBe(`# About the level.

${SECTIONS}`);
});

test("folds a section, turns it off, and removes it", async ({ page }) => {
  const sheet = SECTIONS.replace(/\bID\b/g, (_, at) => String(at).padStart(12, "0"));
  await openEvents(page, { [LEVEL]: sheet }, "Grid");
  const bar = page.locator(".event-section");
  const pick = async (item: string) => {
    await button(page, "More actions for Coins").click();
    await page.getByRole("menuitem", { name: item }).click();
  };
  await button(page, "Show the events of Coins").click();
  await expect(page.locator(".event")).toHaveCount(0);
  await pick("New event in this section");
  await expect(page.locator(".event")).toHaveCount(3);
  await expect(row(page, "Event 3")).toBeFocused();
  await page.keyboard.press("Delete");
  await pick("Turn off the section");
  await expect(bar).toContainText("2 events, off");
  expect(await saved(page)).toBe(`disabled ${SECTIONS}`);

  page.once("dialog", (question) => question.dismiss());
  await pick("Delete with its events");
  await expect(bar).toBeVisible();
  page.once("dialog", (question) => question.accept());
  await row(page, "Section Coins").focus();
  await page.keyboard.press("Delete");
  await expect(bar).toHaveCount(0);
  await expect(page.locator(".event")).toHaveCount(0);
  await button(page, "Undo").click();
  await pick("Remove the section, keep its events");
  await expect(page.locator(".event.off")).toHaveCount(2);
});

test("joins conditions with xor, and refuses what xor cannot join", async ({ page }) => {
  await openEvents(page, { [LEVEL]: EVENTS });
  const word = page.locator(".event-list select.word");
  await word.first().selectOption("xor");
  await expect(word.first()).toHaveValue("xor");
  await expect(page.locator(".event-list .any-of")).toHaveCount(1);
  await word.nth(1).selectOption("or");
  // One group now, with one word.
  await expect(word.first()).toHaveValue("or");
  await word.nth(1).selectOption("and");
  expect(await words(page)).toEqual(["or", "and"]);
  await button(page, "Add condition to Event 1: Collect").click();
  const condition = page.getByRole("dialog", { name: "New condition" });
  await condition.getByLabel("Joined to the condition above with").selectOption("xor");
  await condition.getByLabel("What to test").selectOption("Scene");
  await condition
    .getByRole("combobox", { name: "Condition", exact: true })
    .selectOption("justStarted");
  await condition.getByRole("button", { name: "Add" }).click();
  await expect(condition.getByRole("alert")).toContainText("not about Player and the game");
  await condition.getByRole("button", { name: "Cancel" }).click();
  expect(await words(page)).toEqual(["or", "and"]);
});
