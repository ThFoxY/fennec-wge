import type { Locator, Page } from "@playwright/test";
import { sampleFiles } from "../src/project-files.fixture.ts";
import { expect, openZip, sampleZip, test } from "./editor-page.ts";

const LEVEL = "scenes/level-1/level-1.events";
const SCORE = "objects/score-display.object.json";
/** The game stops with an error when Space is pressed: what a page outside the frame can see. */
const STOPS = `function again()
  do again()

event k3x9w2a7p1qd "Stop"
  when Keyboard.keyPressedByPosition("Space")
  do again()
`;

/** The sample has an object of a plugin that Fennec does not have: this one can be played. */
const playable = (changes: Record<string, string> = {}) =>
  sampleZip({
    [SCORE]: Buffer.from(sampleFiles().get(SCORE) ?? [])
      .toString()
      .replace("example.text", "fennec.text"),
    ...changes,
  });

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const dialog = (page: Page, name = "Playing Level 1") => page.getByRole("dialog", { name });

function gameFrame(page: Page) {
  const frame = page.frame({ url: /play\.html$/ });
  if (frame === null) throw new Error("The game has a frame");
  return frame;
}

/** What the game draws, read just after it does: the canvas is empty later. */
const picture = (page: Page) =>
  gameFrame(page).evaluate(
    () =>
      new Promise<string | undefined>((resolve) => {
        requestAnimationFrame(() => resolve(document.querySelector("canvas")?.toDataURL()));
      }),
  );

/** Waits for the first picture: a computer without a GPU takes its time. */
const runs = (playing: Locator) =>
  expect(playing.getByRole("status")).toHaveText("Running", { timeout: 15_000 });

test("plays the scene shown, with its events and the keyboard", async ({ page }) => {
  await openZip(page, playable({ [LEVEL]: STOPS }));
  await button(page, "Play scene").click();
  const playing = dialog(page);
  await runs(playing);
  // The player's animation moves: the game draws, tick after tick.
  const first = await picture(page);
  await expect.poll(() => picture(page)).not.toBe(first);
  // The game has the keyboard at once.
  await page.keyboard.press("Space");
  await expect(playing.getByRole("alert")).toContainText("The game stopped: ");
  await expect(playing.getByRole("alert")).toContainText("again");
  await expect(playing.getByRole("status")).toHaveText("Stopped");
  await expect(playing.getByRole("heading")).toBeFocused();

  await playing.getByRole("button", { name: "Restart" }).click();
  await runs(playing);
  await expect(playing.getByRole("alert")).toHaveText("");
  // The keyboard is not held by the game.
  await page.keyboard.press("Shift+Tab");
  await expect(playing.getByRole("button", { name: "Stop" })).toBeFocused();
  await playing.getByRole("button", { name: "Stop" }).click();
  await expect(playing).toBeHidden();
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("plays the scene picked, and gives the focus back", async ({ page }) => {
  await openZip(page, playable());
  await button(page, "Game Over").click();
  await button(page, "Play scene").press("Enter");
  await runs(dialog(page, "Playing Game Over"));
  await dialog(page, "Playing Game Over").getByRole("button", { name: "Stop" }).press("Enter");
  await expect(button(page, "Play scene")).toBeFocused();
});

test("plays the game from its first scene, whatever the scene shown", async ({ page }) => {
  await openZip(page, playable());
  await button(page, "Game Over").click();
  await expect(page.getByRole("application", { name: "Scene Game Over" })).toBeVisible();
  await button(page, "Play game").click();
  await runs(dialog(page, "Playing Level 1"));
});

test("plays edits that are not saved", async ({ page }) => {
  await openZip(page, playable());
  await button(page, "Events").click();
  await button(page, "New event").click();
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  await button(page, "Play scene").click();
  await runs(dialog(page));
  await dialog(page).getByRole("button", { name: "Stop" }).click();
  await expect(page.getByText("Unsaved changes")).toBeVisible();
});

test("refuses to play a project with errors", async ({ page }) => {
  await openZip(page, sampleZip({ [LEVEL]: "event\n  do Nobody.destroy()\n" }));
  await button(page, "Play scene").click();
  await expect(page.getByRole("alert")).toHaveText(
    "Fix the errors of the project first, then play",
  );
  await expect(dialog(page)).toBeHidden();
});

test("the game cannot reach the editor or what it stores", async ({ page }) => {
  await openZip(page, playable());
  await button(page, "Play scene").click();
  await runs(dialog(page));
  const reached = await gameFrame(page).evaluate(() => {
    const works = (what: () => unknown) => {
      try {
        what();
        return true;
      } catch {
        return false;
      }
    };
    return {
      origin: window.origin,
      editor: works(() => window.parent.document.body),
      storage: works(() => window.localStorage),
    };
  });
  expect(reached).toEqual({ origin: "null", editor: false, storage: false });
});

test.describe("a hostile game", () => {
  // Browsers report what the policies refuse.
  test.use({ expectedErrors: /Content.Security.Policy|Refused to|violates|blocked/i });

  test("cannot reach the network, or take its frame to another site", async ({ page }) => {
    const reached: string[] = [];
    await page.route("http://other.test/**", (route) => {
      reached.push(route.request().url());
      return route.fulfill({ contentType: "text/html", body: "<p>Reached</p>" });
    });
    await openZip(page, playable());
    await button(page, "Play scene").click();
    await runs(dialog(page));
    const request = gameFrame(page).evaluate(() => fetch("http://other.test/fetch"));
    await expect(request).rejects.toThrow();
    const refused = page.waitForEvent("console", (message) => /frame-src/.test(message.text()));
    await gameFrame(page).evaluate(() => {
      window.location.href = "http://other.test/page";
    });
    await refused;
    expect(reached).toEqual([]);
  });
});

test.describe("without the script of the page", () => {
  test.use({ expectedErrors: /play\.js|Failed to load|ERR_FAILED|NS_ERROR/ });

  test("says that the game does not load", async ({ page }) => {
    await page.route("**/play.js", (route) => route.abort());
    await openZip(page, playable());
    await button(page, "Play scene").click();
    await expect(dialog(page).getByRole("alert")).toHaveText(
      "The game stopped: its page did not load",
      { timeout: 15_000 },
    );
  });
});

test("says why a game cannot start", async ({ page }) => {
  await openZip(page, sampleZip());
  await button(page, "Play scene").click();
  await expect(dialog(page).getByRole("status")).toHaveText("Stopped");
  await expect(dialog(page).getByRole("alert")).toContainText(
    "example.text, which no plugin gives",
  );
});

test("the page of games runs nothing in a frame that is not isolated", async ({ page }) => {
  // As another site would, to run its own code with the rights of the editor.
  const text = await page.evaluate(async () => {
    const frame = document.createElement("iframe");
    frame.src = "/play.html";
    const loaded = new Promise((resolve) => frame.addEventListener("load", resolve));
    document.body.append(frame);
    await loaded;
    return frame.contentDocument?.body.textContent?.trim();
  });
  expect(text).toBe("This page plays games inside the Fennec editor only.");
});
