import { download, expect, openZip, sampleZip, test } from "./editor-page.ts";

test("creates, colors, fills and deletes a folder", async ({ page }) => {
  await openZip(page, sampleZip());
  const tree = page.getByRole("complementary", { name: "Project" });
  await tree.getByRole("button", { name: "New folder" }).click();
  const dialog = page.getByRole("dialog", { name: "New folder" });
  await dialog.getByLabel("Name").fill("items");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog.getByRole("alert")).toContainText("already has the folder Items");
  await dialog.getByLabel("Name").fill("Treasures");
  await dialog.getByLabel("Inside").selectOption("Items");
  await dialog.getByRole("radio", { name: "Blue" }).focus();
  await page.keyboard.press("Space");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden();
  await expect(tree.getByRole("heading", { name: "Treasures" })).toBeVisible();

  // From its settings, then by dragging it.
  await tree.getByRole("button", { name: "Settings of the object Coin" }).click();
  const settings = page.getByRole("dialog", { name: "Object Coin" });
  await settings.getByLabel("Folder").selectOption("Items/Treasures");
  await settings.getByRole("button", { name: "Apply" }).click();
  await expect(settings).toBeHidden();
  const treasures = tree
    .locator("li.folder")
    .filter({ has: page.getByRole("heading", { name: "Treasures" }) })
    .last();
  const coin = treasures.getByRole("button", { name: "Settings of the object Coin" });
  await expect(coin).toBeVisible();
  await coin.dragTo(tree.getByRole("heading", { name: "Characters" }));
  await expect(page.getByRole("status")).toHaveText("Moved Coin to Characters");
  await expect(coin).toBeHidden();

  const saved = await download(page);
  expect(saved.get("folders/items/treasures.folder.json")?.toString()).toBe(
    '{\n  "color": "#a7b7e0",\n  "path": "Items/Treasures"\n}\n',
  );
  expect(saved.get("objects/coin.object.json")?.toString()).toContain('"folder": "Characters"');

  const menu = (folder: string) =>
    tree.getByRole("button", { name: `More actions for the folder ${folder}`, exact: true });
  await menu("Items/Treasures").click();
  await page.getByRole("menuitem", { name: "Name, place and color…" }).click();
  const change = page.getByRole("dialog", { name: "Folder Items/Treasures" });
  await change.getByLabel("Name").fill("Gold");
  await change.getByRole("button", { name: "Apply" }).click();
  await expect(tree.getByRole("heading", { name: "Gold" })).toBeVisible();
  await menu("Items").click();
  await page.getByRole("menuitem", { name: "Delete, keep its content" }).click();
  await expect(tree.getByRole("heading", { name: "Items" })).toBeHidden();
  await expect(menu("Gold")).toBeVisible();

  // The question lists what goes with the folder.
  let question = "";
  page.once("dialog", (asked) => {
    question = asked.message();
    void asked.accept();
  });
  await menu("Characters").click();
  await page.getByRole("menuitem", { name: "Delete with its content…" }).click();
  await expect(page.getByRole("status")).toHaveText("Removed Characters");
  expect(question).toContain('Delete the folder "Characters" with its 2 objects: ');
  expect(question).toContain("Coin");
  await expect(tree.getByRole("heading", { name: "Characters" })).toBeHidden();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(tree.getByRole("heading", { name: "Characters" })).toBeVisible();
});
