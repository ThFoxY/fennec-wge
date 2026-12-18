import { expect, type Locator, test } from "@playwright/test";

const BACKENDS = ["webgl2", "webgpu"] as const;

// CI runners have only a software WebGPU, too slow to animate and unreliable at uploading
// images: there the page starts the WebGL2 view alone. WebGPU is checked on real GPUs.
const ci = process.env["CI"] !== undefined;
const PAGE = ci ? "/?views=webgl2" : "/";

/** Waits for a view to start, and skips the test if its graphics API is missing here. */
async function started(view: Locator, backend: (typeof BACKENDS)[number]): Promise<void> {
  await expect(view).not.toHaveAttribute("data-status", "loading", { timeout: 30_000 });
  const status = await view.getAttribute("data-status");
  const message = await view.locator(".status").textContent();
  test.skip(
    backend === "webgpu" && status === "unavailable",
    `This browser has no WebGPU: ${message}`,
  );
  expect(status, message ?? "").toBe("running");
  await expect(view).toHaveAttribute("data-backend", backend);
}

// An error in either view fails the test, even when the view it checks looks right.
let pageErrors: string[] = [];
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
});
test.afterEach(() => {
  expect(pageErrors, "errors thrown in the page").toEqual([]);
});

for (const backend of BACKENDS) {
  test.describe(`the ${backend} view`, () => {
    test.skip(ci && backend === "webgpu", "CI has only a software WebGPU: checked on real GPUs");
    test("shows the animated fennec", async ({ page }) => {
      await page.goto(PAGE, { waitUntil: "domcontentloaded" });
      const view = page.locator(`[data-view="${backend}"]`);
      await started(view, backend);
      // The idle animation shows a new frame every half second.
      const cell = (await view.getAttribute("data-fennec-cell")) ?? "";
      await expect(view).not.toHaveAttribute("data-fennec-cell", cell, { timeout: 5_000 });
      // And the picture changes: polled, since the two idle frames take turns.
      const screen = view.locator("iframe");
      const before = await screen.screenshot();
      await expect
        .poll(async () => (await screen.screenshot()).equals(before), {
          message: "the view shows new frames",
          timeout: 5_000,
        })
        .toBe(false);
    });

    test("walks the fennec with the arrow keys", async ({ page }) => {
      await page.goto(PAGE, { waitUntil: "domcontentloaded" });
      const view = page.locator(`[data-view="${backend}"]`);
      await started(view, backend);
      const start = Number(await view.getAttribute("data-fennec-x"));
      await page.keyboard.down("ArrowRight");
      await expect
        .poll(async () => Number(await view.getAttribute("data-fennec-x")), { timeout: 5_000 })
        .toBeGreaterThan(start + 20);
      await page.keyboard.up("ArrowRight");
    });

    test("collects the gem in the fennec's way, and the score goes up", async ({ page }) => {
      await page.goto(PAGE, { waitUntil: "domcontentloaded" });
      const view = page.locator(`[data-view="${backend}"]`);
      await started(view, backend);
      await expect(view).toHaveAttribute("data-score", "0");
      await page.keyboard.down("ArrowRight");
      await expect(view).toHaveAttribute("data-score", "10", { timeout: 5_000 });
      await page.keyboard.up("ArrowRight");
    });
  });
}

test("in the cliffs, the climber jumps over the wall and lands", async ({ page }) => {
  await page.goto(`/?scene=cliffs${ci ? "&views=webgl2" : ""}`, { waitUntil: "domcontentloaded" });
  const view = page.locator('[data-view="webgl2"]');
  await started(view, "webgl2");
  await expect(view).toHaveAttribute("data-on-floor", "true");
  await page.keyboard.down("ArrowRight");
  // The wall's left side is at x 160: the climber stops at 144.
  await expect(view).toHaveAttribute("data-fennec-x", "144", { timeout: 5_000 });
  await page.keyboard.press("Space");
  await expect
    .poll(async () => Number(await view.getAttribute("data-fennec-x")), { timeout: 5_000 })
    .toBeGreaterThan(176);
  await expect(view).toHaveAttribute("data-on-floor", "true");
  await expect(view).toHaveAttribute("data-fennec-y", "238");
  await page.keyboard.up("ArrowRight");
});

test("the game's keys do not scroll the page around it", async ({ page }) => {
  // A window too short for the page, so that these keys would scroll it.
  await page.setViewportSize({ width: 900, height: 300 });
  await page.goto(PAGE, { waitUntil: "domcontentloaded" });
  await started(page.locator('[data-view="webgl2"]'), "webgl2");
  const scrollable = await page.evaluate(
    () => document.documentElement.scrollHeight > window.innerHeight,
  );
  expect(scrollable, "the page is taller than the window").toBe(true);
  for (const key of ["ArrowDown", "Space", "PageDown", "End"]) {
    await page.keyboard.press(key);
    expect(await page.evaluate(() => window.scrollY), `${key} keeps the page still`).toBe(0);
  }
  // Other keys keep their meaning: the page still scrolls by other means.
  await page.mouse.wheel(0, 200);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

test("a WebGPU view that cannot take the images says so, and the other view runs", async ({
  page,
}) => {
  // As some software GPUs do in CI: WebGPU starts, then refuses to copy images.
  await page.addInitScript(() => {
    if (typeof GPUQueue === "undefined") return;
    GPUQueue.prototype.copyExternalImageToTexture = () => {
      throw new DOMException("Failed to copy content from external image.", "OperationError");
    };
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await started(page.locator('[data-view="webgl2"]'), "webgl2");
  const webgpu = page.locator('[data-view="webgpu"]');
  await expect(webgpu).not.toHaveAttribute("data-status", "loading", { timeout: 30_000 });
  await expect(webgpu).toHaveAttribute("data-status", "unavailable");
  await expect(webgpu.locator(".status")).toContainText("could not be sent to the GPU");
});
