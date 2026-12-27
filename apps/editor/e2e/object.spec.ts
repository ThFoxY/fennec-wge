import type { Page } from "@playwright/test";
import { download, expect, openZip, sampleZip, test } from "./editor-page.ts";

const LEVEL = "scenes/level-1/level-1.events";
const SHEET = "assets/sprites/fennec.png";
const EVENTS = `event k3x9w2a7p1qd
  when Player.lives > 0
  do Player.playAnimation("run")
`;

async function openObject(page: Page, name: string) {
  await page.getByRole("button", { name: `Settings of the object ${name}` }).press("Enter");
  return page.getByRole("dialog", { name: `Object ${name}` });
}

const read = (files: Map<string, Buffer>, path: string) =>
  JSON.parse(files.get(path)?.toString() ?? "");

test("changes the animations of an object, and its events follow", async ({ page }) => {
  await openZip(page, sampleZip({ [LEVEL]: EVENTS }));
  const dialog = await openObject(page, "Player");
  const animation = dialog.getByRole("combobox", { name: "Animation", exact: true });
  await expect(dialog.getByRole("img", { name: "Preview of idle" })).toBeVisible();

  await animation.selectOption("run");
  await dialog.getByLabel("Animation name").fill("sprint");
  await dialog.getByLabel("Frames per second").fill("12");

  await dialog.getByRole("button", { name: "Add animation" }).click();
  await expect(dialog.getByLabel("Animation name")).toBeFocused();
  await dialog.getByLabel("Animation name").fill("jump");
  await dialog.getByLabel("Starts over at the end").uncheck();
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog.getByRole("alert")).toHaveText('The animation "jump" has no frame: add one');

  // From the last cell to the third one, then the first cell with a click.
  await dialog.getByRole("combobox", { name: "Image", exact: true }).selectOption(SHEET);
  await dialog.getByLabel("From cell").fill("4");
  await dialog.getByLabel("To cell").fill("2");
  await dialog.getByRole("button", { name: "Add frames" }).click();
  const sheet = dialog.getByRole("img", { name: "Preview of the image and its grid" });
  const box = await sheet.boundingBox();
  if (box === null) throw new Error("The image has no place in the page");
  await sheet.click({ position: { x: box.width / 12, y: box.height / 2 } });
  await expect(dialog.getByRole("radio")).toHaveCount(4);
  await expect(dialog.getByRole("radio", { name: "Frame 4" })).toBeChecked();
  await dialog.getByRole("button", { name: "Move earlier" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Frame 3 of 4");
  await dialog.getByRole("radio", { name: "Frame 1" }).check();
  await dialog.getByRole("button", { name: "Remove frame" }).click();
  await dialog.getByLabel("Played when the object appears").selectOption("jump");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("No problems found.")).toBeVisible();

  const files = await download(page);
  const { animations, startAnimation } = read(files, "objects/player.object.json").properties;
  expect(startAnimation).toBe("jump");
  expect(Object.keys(animations)).toEqual(["idle", "jump", "sprint"]);
  expect(animations.sprint.fps).toBe(12);
  expect(animations.jump).toEqual({
    fps: 10,
    frames: [3, 0, 2].map((cell) => ({ cell, image: SHEET })),
    loop: false,
  });
  expect(files.get(LEVEL)?.toString()).toBe(EVENTS.replace("run", "sprint"));
});

test("plays an animation in the dialog, and stops it", async ({ page }) => {
  await openZip(page, sampleZip());
  const dialog = await openObject(page, "Player");
  await dialog.getByRole("combobox", { name: "Animation", exact: true }).selectOption("run");
  const inner = dialog.getByRole("img", { name: "Preview of run" }).locator("svg");
  const first = await inner.getAttribute("viewBox");
  await expect(inner).not.toHaveAttribute("viewBox", first ?? "");
  await dialog.getByRole("button", { name: "Pause" }).click();
  await expect(dialog.getByRole("button", { name: "Play", exact: true })).toBeVisible();
});

test("adds a behavior and changes its settings", async ({ page }) => {
  await openZip(page, sampleZip());
  const dialog = await openObject(page, "Player");
  await dialog.getByLabel("Behavior to add").selectOption("fennec.platform");
  await dialog.getByRole("button", { name: "Add behavior" }).click();
  // A value the plugin refuses stays in its field, to be corrected.
  await dialog.getByLabel("Gravity").fill("0");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Expected a number above 0");
  await dialog.getByLabel("Gravity").fill("900");
  await dialog.getByLabel("Jump speed, in pixels per second").fill("420");
  await dialog.getByRole("button", { name: "Add behavior" }).click();
  await dialog.getByRole("button", { name: "Remove the behavior Solid" }).click();
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toBeHidden();
  const files = await download(page);
  expect(read(files, "objects/player.object.json").behaviors).toEqual([
    { name: "Platform", properties: { gravity: 900, jumpSpeed: 420 }, type: "fennec.platform" },
  ]);
});

test("changes the variables of an object, a scene and the game", async ({ page }) => {
  await openZip(page, sampleZip({ [LEVEL]: EVENTS }));
  const dialog = await openObject(page, "Player");
  await dialog.getByRole("button", { name: "Remove the variable lives" }).click();
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    `${LEVEL}, line 2: The object "Player" has no variable named "lives"`,
  );
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  const again = await openObject(page, "Player");
  await again.getByLabel("Name", { exact: true }).last().fill("hearts");
  await again.getByRole("button", { name: "Add variable" }).click();
  await expect(again.getByLabel("Name", { exact: true }).last()).toBeFocused();
  await page.keyboard.type("title");
  await again.getByLabel("Type").last().selectOption("string");
  await again.getByLabel("Value").last().fill("The brave");
  await again.getByRole("button", { name: "Apply" }).click();
  await expect(again).toBeHidden();

  await page.getByRole("button", { name: "Settings of the scene Level 1" }).click();
  const scene = page.getByRole("dialog", { name: "Scene Level 1" });
  await scene.getByRole("button", { name: "Add variable" }).click();
  await page.keyboard.type("goal");
  await scene.getByRole("button", { name: "Apply" }).click();
  await expect(scene).toBeHidden();

  await page.getByRole("button", { name: "Game variables" }).click();
  const game = page.getByRole("dialog", { name: "Game variables" });
  await game.getByRole("button", { name: "Add variable" }).click();
  await page.keyboard.type("best");
  // Typed key by key: "-" alone is not a number yet.
  await game.getByLabel("Value").last().press("Delete");
  await game.getByLabel("Value").last().fill("");
  await game.getByLabel("Value").last().pressSequentially("-5");
  await game.getByRole("button", { name: "Apply" }).click();
  await expect(game).toBeHidden();
  await expect(page.getByText("No problems found.")).toBeVisible();

  const files = await download(page);
  expect(read(files, "objects/player.object.json").variables).toEqual({
    hasKey: false,
    hearts: 3,
    title: "The brave",
  });
  expect(files.get(LEVEL)?.toString()).toBe(EVENTS.replace("lives", "hearts"));
  expect(read(files, "scenes/level-1/scene.json").variables).toMatchObject({ goal: 0 });
  expect(read(files, "fennec.json").variables).toMatchObject({ best: -5 });
});

test("changes the picture of a backdrop and the look of a counter", async ({ page }) => {
  const score = {
    behaviors: [],
    folder: "",
    id: "s1c9o3r5e7dk",
    name: "ScoreDisplay",
    properties: {},
    type: "fennec.counter",
    variables: {},
  };
  const path = "objects/score-display.object.json";
  await openZip(page, sampleZip({ [path]: JSON.stringify(score) }));
  const ground = await openObject(page, "Ground");
  await ground.getByLabel("Cell", { exact: true }).fill("2");
  await ground.getByRole("button", { name: "Use this picture" }).click();
  await expect(ground.getByRole("img", { name: /^Now: .+, cell 2$/ })).toBeVisible();
  // Enter chooses the cell: it does not apply the dialog without it.
  await ground.getByLabel("Cell", { exact: true }).fill("1");
  await ground.getByLabel("Cell", { exact: true }).press("Enter");
  await expect(ground.getByRole("img", { name: /^Now: .+, cell 1$/ })).toBeVisible();
  await ground.getByRole("button", { name: "Apply" }).click();
  await expect(ground).toBeHidden();

  const counter = await openObject(page, "ScoreDisplay");
  await counter.getByLabel("Font size, in pixels").fill("0");
  await counter.getByLabel("Color").fill("#ff8800");
  await counter.getByLabel("Font size, in pixels").fill("24");
  await counter.getByRole("button", { name: "Apply" }).click();
  await expect(counter).toBeHidden();
  const files = await download(page);
  expect(read(files, "objects/ground.object.json").properties).toMatchObject({ cell: 1 });
  expect(read(files, path).properties).toEqual({ color: "#ff8800", size: 24 });
});

test("asks to fix the project before it changes an object", async ({ page }) => {
  await openZip(page, sampleZip({ [LEVEL]: "event\n  do Player.oops()\n" }));
  await page.getByRole("button", { name: "Settings of the object Player" }).click();
  await expect(page.getByRole("alert")).toContainText("Fix the errors of the project first");
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: "Game variables" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
});
