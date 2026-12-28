import { crc32, deflateSync } from "node:zlib";
import type { Page } from "@playwright/test";
import { strFromU8 } from "fflate";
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
  // The zoom is 100% until the editor has measured the view and fitted the scene in it.
  await expect(page.locator(".scene-tools .zoom").first()).not.toHaveText("100%");
});

test("draws the scene with the game's renderer", async ({ page }) => {
  await expect(view(page).locator("svg")).toHaveAttribute("data-drawn", "true");
  await expect(view(page).locator("canvas")).toHaveCount(1);
  await page.getByRole("button", { name: "Game Over", exact: true }).click();
  await expect(page.getByRole("application", { name: "Scene Game Over" })).toBeVisible();
  await expect(page.locator(".scene-view svg")).toHaveAttribute("data-drawn", "true");
});

test("builds a level with the pointer and saves only what changed", async ({ page }) => {
  await page.getByRole("button", { name: "Coin", exact: true }).click();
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
  expect([Math.abs(moved.x % 16), Math.abs(moved.y % 16)]).toEqual([0, 0]);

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
  await page.getByRole("button", { name: "Coin", exact: true }).press("Enter");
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
  const zoom = page.locator(".scene-tools .zoom").first();
  const before = await zoom.textContent();
  await view(page).hover();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -200);
  await page.keyboard.up("Control");
  await expect(zoom).not.toHaveText(before ?? "");
  await page.getByRole("button", { name: "Show all" }).click();
  await expect(zoom).toHaveText(before ?? "");

  await page.getByRole("button", { name: "Coin", exact: true }).click();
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

test("keeps the picture between edits instead of loading the images again", async ({ page }) => {
  const canvas = view(page).locator("canvas");
  await expect(view(page).locator("svg")).toHaveAttribute("data-drawn", "true");
  await canvas.evaluate((element) => {
    element.dataset["first"] = "true";
  });
  await page.getByRole("button", { name: "Coin", exact: true }).press("Enter");
  // Held down, Enter places one object, not a pile.
  await view(page).focus();
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  const undo = page.getByRole("button", { name: "Undo" });
  await undo.press("Enter");
  await expect(undo).toBeDisabled();
  // The focus is not lost with the button that had it.
  await expect(page.getByRole("status")).toBeFocused();
  await page.getByRole("button", { name: "Redo" }).press("Enter");
  await expect(info(page)).toContainText("Coin at");
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toHaveAttribute("data-first", "true");
});

test("does not mix an undo, or a scroll, with a move that is not finished", async ({ page }) => {
  await page.getByRole("button", { name: "Coin", exact: true }).click();
  await view(page).click({ position: { x: 200, y: 200 } });
  await view(page).press("Escape");
  const placed = await place(page);
  await page.keyboard.down("ArrowRight");
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.up("ArrowRight");
  expect(await place(page)).toEqual(placed);
  await expect(page.getByRole("button", { name: "Redo" })).toBeEnabled();

  // Scrolled by 100 pixels during the drag, the instance is still under the pointer.
  const zoom = Number.parseInt(
    (await page.locator(".scene-tools .zoom").first().textContent()) ?? "",
    10,
  );
  const box = await view(page).boundingBox();
  if (box === null) throw new Error("the scene is not shown");
  await page.mouse.move(box.x + 200, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 210, box.y + 200);
  await page.mouse.wheel(0, 100);
  await expect(async () => {
    await page.mouse.move(box.x + 211, box.y + 200);
    await page.mouse.move(box.x + 210, box.y + 200);
    const edge = await view(page).locator(".selected").getAttribute("d");
    const top = Number(/^M\S+ (\S+?)h/.exec(edge ?? "")?.[1]);
    expect(Math.abs(top - 200)).toBeLessThan(20);
  }).toPass();
  await page.mouse.up();
  const moved = await place(page);
  expect(Math.abs(moved.y - placed.y - 10_000 / zoom)).toBeLessThan(10);
});

test("shows a scene with an error, and refuses to change it", async ({ page }) => {
  await openZip(page, sampleZip({ "scenes/level-1/level-1.events": "oops\n" }));
  await expect(page.locator(".problems")).toContainText("level-1.events");
  const fixed = page.getByLabel("Fixed to the screen");
  await expect(fixed).not.toBeChecked();
  await fixed.click();
  await expect(page.getByRole("alert")).toContainText("Fix the errors of the project first");
  await expect(fixed).not.toBeChecked();
});

test("does not decode images that would fill the memory", async ({ page }) => {
  const huge = sampleFiles().get("assets/sprites/gem-0.png");
  if (huge === undefined) throw new Error("no image");
  // The size a PNG gives in its header.
  new DataView(huge.buffer).setUint32(16, 20_000);
  new DataView(huge.buffer).setUint32(20, 20_000);
  // And an instance so far away that its place on the screen is not a number any more.
  const lines = strFromU8(sampleFiles().get(INSTANCES) ?? new Uint8Array());
  const far = { ...JSON.parse(lines.split("\n")[0] ?? ""), id: "zzzzzzzzzzz2", x: 1.7e308 };
  await openZip(
    page,
    sampleZip({
      "assets/sprites/gem-0.png": huge,
      [INSTANCES]: `${lines}${JSON.stringify(far)}\n`,
    }),
  );
  await expect(page.getByText("more than 100 million pixels")).toBeVisible();
  await expect(view(page).locator("svg")).toHaveAttribute("data-drawn", "false");
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(view(page).locator(".boxes")).toHaveAttribute("d", /^M[^IN]+$/);
  await page.getByRole("button", { name: "Coin", exact: true }).click();
  await view(page).click();
  await expect(info(page)).toContainText("Coin at");
});

/** The rectangle of the selection, on the screen. */
async function outline(page: Page) {
  const path = await view(page).locator(".selected").getAttribute("d");
  const [x = 0, y = 0, width = 0, height = 0] = (path ?? "").match(/-?[\d.]+/g)?.map(Number) ?? [];
  return { x, y, width, height };
}

test("changes the size of an instance with its handles", async ({ page }) => {
  await page.getByRole("button", { name: "Ground", exact: true }).click();
  await view(page).click({ position: { x: 150, y: 150 } });
  // While an object is being placed, a click beside the last one places another.
  await expect(view(page).locator(".handle")).toHaveCount(0);
  await view(page).press("Escape");
  await expect(view(page).locator(".handle")).toHaveCount(8);
  const before = await outline(page);
  const box = await view(page).boundingBox();
  const handle = await view(page).locator('[data-edge="1 0"]').boundingBox();
  if (box === null || handle === null) throw new Error("the scene is not shown");
  await page.mouse.move(handle.x + 5, handle.y + 5);
  await page.mouse.down();
  await page.mouse.move(handle.x + 105, handle.y + 45, { steps: 4 });
  await page.mouse.up();
  const after = await outline(page);
  expect(after).toMatchObject({ x: before.x, y: before.y, height: before.height });
  expect(Math.abs(after.width - before.width - 100)).toBeLessThan(5);
  // The instance itself can still be dragged, at its new size.
  await page.mouse.move(box.x + after.x + after.width - 4, box.y + after.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + after.x + after.width - 4, box.y + after.y + 44, { steps: 4 });
  await page.mouse.up();
  expect((await outline(page)).width).toBeCloseTo(after.width);
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await outline(page)).toEqual(before);
});

test("changes the settings of an instance, and saves only its line", async ({ page }) => {
  await instances(page).selectOption({ label: "Player (32, 200)" });
  const settings = page.getByRole("group", { name: "Selected: Player" });
  await settings.getByLabel("Width").fill("64.4");
  // Leaving a field for the scene keeps what was typed, for the instance it was typed for.
  await view(page).click({ position: { x: 5, y: 5 } });
  await expect(settings).toBeHidden();
  await instances(page).selectOption({ label: "Player (32, 200)" });
  await expect(settings.getByLabel("Width")).toHaveValue("64");
  await settings.getByLabel("lives").fill("5");
  await settings.getByLabel("lives").press("Enter");
  await settings.getByLabel("hasKey").check();
  await expect(settings.getByRole("button", { name: "Reset hasKey to false" })).toBeVisible();
  await settings.getByRole("button", { name: "Reset hasKey to false" }).press("Enter");
  await expect(settings.getByLabel("hasKey")).not.toBeChecked();
  await settings.getByLabel("Layer").selectOption("HUD");
  await expect(page.getByRole("radio", { name: "HUD" })).toBeChecked();
  await expect(info(page)).toHaveText("Player at 32, 200");

  const before = strFromU8(sampleFiles().get(INSTANCES) ?? new Uint8Array()).split("\n");
  const saved = (await download(page)).get(INSTANCES)?.toString().split("\n") ?? [];
  const height = await settings.getByLabel("Height").inputValue();
  expect(saved.filter((line) => !before.includes(line))).toEqual([
    `{"height":${height},"id":"5n6m7b8v9c0x","layerId":"m5p0a7s3d9fg","objectId":"p3l9y8e7r2ab","variables":{"lives":5},"width":64,"x":32,"y":200}`,
  ]);
  await settings.getByRole("button", { name: "Use the picture's size" }).press("Enter");
  await expect(settings.getByLabel("Width")).toHaveValue(height);
});

test("goes from one field to the next, with one edit for each", async ({ page }) => {
  await instances(page).selectOption({ label: "Player (32, 200)" });
  const settings = page.getByRole("group", { name: "Selected: Player" });
  await settings.getByLabel("X", { exact: true }).fill("40");
  await page.keyboard.press("Tab");
  await expect(settings.getByLabel("Y", { exact: true })).toBeFocused();
  await expect(info(page)).toHaveText("Player at 40, 200");
  await settings.getByLabel("X", { exact: true }).fill("50");
  await settings.getByLabel("hasKey").click();
  await expect(settings.getByLabel("hasKey")).toBeChecked();
  await expect(info(page)).toHaveText("Player at 50, 200");

  // An arrow key held down is one edit, made when it is released.
  await settings.getByLabel("Y", { exact: true }).focus();
  for (let press = 0; press < 4; press++) await page.keyboard.down("ArrowUp");
  await page.keyboard.up("ArrowUp");
  await expect(info(page)).toHaveText("Player at 50, 204");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(info(page)).toHaveText("Player at 50, 200");

  // The instance goes to another layer, and its settings with it.
  const layer = settings.getByLabel("Layer");
  await layer.focus();
  await layer.selectOption("HUD");
  await expect(page.getByRole("radio", { name: "HUD" })).toBeChecked();
  await expect(layer).toBeFocused();
  await expect(layer).toHaveValue("m5p0a7s3d9fg");
});

test("shows the variables of the object as they are, whatever their names", async ({ page }) => {
  const path = "objects/player.object.json";
  const player = JSON.parse(strFromU8(sampleFiles().get(path) ?? new Uint8Array()));
  player.variables = { constructor: 1, lives: 3, story: "One\ntwo" };
  await openZip(page, sampleZip({ [path]: JSON.stringify(player) }));
  await instances(page).selectOption({ label: "Player (32, 200)" });
  const settings = page.getByRole("group", { name: "Selected: Player" });
  await settings.getByLabel("lives").fill("5");
  await settings.getByLabel("lives").press("Enter");
  await expect(settings.getByLabel("constructor")).toHaveValue("1");
  await expect(settings.getByRole("button", { name: /^Reset/ })).toHaveCount(1);
  await expect(settings.getByLabel("story")).toHaveValue("One\ntwo");
});

test("leaves the size alone when a handle comes back to where it was", async ({ page }) => {
  await instances(page).selectOption({ label: "Player (32, 200)" });
  const handle = await view(page).locator('[data-edge="1 1"]').boundingBox();
  if (handle === null) throw new Error("no handle");
  await page.mouse.move(handle.x + 5, handle.y + 5);
  await page.mouse.down();
  await page.mouse.move(handle.x + 65, handle.y + 45);
  await page.mouse.move(handle.x + 5, handle.y + 5);
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});

/** A PNG image: 8 × 8 pixels, the left half red and the right half blue. */
function stripes(): Uint8Array<ArrayBuffer> {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, check]);
  };
  // 8 × 8, 8 bits for each of red, green and blue; each row starts with its filter, none.
  const header = Buffer.from([0, 0, 0, 8, 0, 0, 0, 8, 8, 2, 0, 0, 0]);
  const row = [0, ...Array(4).fill([255, 0, 0]).flat(), ...Array(4).fill([0, 0, 255]).flat()];
  const rows = Buffer.from(Array(8).fill(row).flat());
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return new Uint8Array(
    Buffer.concat([
      signature,
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(rows)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

test.describe(() => {
  // To take a screenshot in WebKit, Playwright adds a style that the policy of the page refuses.
  test.use({ bypassCSP: true });

  test("repeats the picture of a backdrop, and stretches the one of an active", async ({
    page,
  }) => {
    const read = (path: string) =>
      JSON.parse(strFromU8(sampleFiles().get(path) ?? new Uint8Array()));
    const [ground, player] = ["objects/ground.object.json", "objects/player.object.json"];
    const image = "assets/stripes.png";
    const animations = { idle: { fps: 1, frames: [{ image }], loop: true } };
    const place = (id: string, objectId: string, more: object) =>
      JSON.stringify({ id, objectId, layerId: "9e2r8w4t6y1u", ...more });
    await openZip(
      page,
      sampleZip({
        [image]: stripes(),
        [`${image}.json`]: '{"filtering":"smooth","grid":null}',
        [ground]: JSON.stringify({ ...read(ground), properties: { image } }),
        [player]: JSON.stringify({
          ...read(player),
          properties: { animations, startAnimation: "idle" },
        }),
        [INSTANCES]: [
          place("a00000000001", "g7r0u6n1d4wv", { x: 960, y: 256 }),
          place("a00000000002", "g7r0u6n1d4wv", { x: 960, y: 266, width: 36, height: 8 }),
          place("a00000000003", "p3l9y8e7r2ab", { x: 960, y: 276, width: 40, height: 8 }),
        ].join("\n"),
      }),
    );
    await expect(view(page).locator("svg")).toHaveAttribute("data-drawn", "true");
    await page.getByRole("button", { name: "Show all" }).click();
    await view(page).focus();
    for (let press = 0; press < 12; press++) await page.keyboard.press("+");
    const edge = (await view(page).locator(".edge").getAttribute("d")) ?? "";
    const [left = 0, top = 0, width = 0] = edge.match(/-?[\d.]+/g)?.map(Number) ?? [];
    const zoom = width / 1920;
    expect(zoom).toBeCloseTo(8);
    /** The color at a place of the scene, from its center line. */
    const shot = (await view(page).screenshot({ scale: "css" })).toString("base64");
    const colorAt = (x: number, y: number) =>
      page.evaluate(
        async ({ data, at }) => {
          const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
          const picture = await createImageBitmap(new Blob([bytes]));
          const canvas = document.createElement("canvas");
          canvas.width = picture.width;
          canvas.height = picture.height;
          const context = canvas.getContext("2d");
          context?.drawImage(picture, 0, 0);
          const [red = 0, , blue = 0] = context?.getImageData(at.x, at.y, 1, 1).data ?? [];
          return red > 240 && blue < 15
            ? "red"
            : blue > 240 && red < 15
              ? "blue"
              : `${red} ${blue}`;
        },
        { data: shot, at: { x: Math.floor(left + x * zoom), y: Math.floor(top + y * zoom) } },
      );
    const colors = (y: number, places: readonly number[]) =>
      Promise.all(places.map((x) => colorAt(960 + x, y)));
    // Its edges are clean: the repeated picture beside it does not make it repeat too.
    expect(await colors(260, [0.2, 2, 6, 7.8])).toEqual(["red", "red", "blue", "blue"]);
    // The last one is cut in its red half.
    expect(await colors(270, [2, 6, 10, 14, 30, 34])).toEqual([
      "red",
      "blue",
      "red",
      "blue",
      "blue",
      "red",
    ]);
    expect(await colors(280, [2, 14, 26, 38])).toEqual(["red", "red", "blue", "blue"]);
  });
});
