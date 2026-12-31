import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { layer, serveCity, type Feature } from "./cityTiles";
import { auditTouchSizes, expect, test } from "./fixtures";

const TILES = 2 ** 14;
const LON = (12967.5 / TILES) * 360 - 180;
const LAT = (Math.atan(Math.sinh(Math.PI * (1 - (2 * 7663.5) / TILES))) * 180) / Math.PI;
const LINK = `/design?c=${LAT.toFixed(6)},${LON.toFixed(6)}&n=Sok+Hotel&r=1`;

const place = (name: string, category: string, x: number, y: number): Feature => ({
  type: 1,
  points: [[x, y]],
  properties: { id: name, "@name": name, basic_category: category, confidence: 1 },
});

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const start = async (page: Page, template: string) => {
  await page.goto(LINK);
  await page.getByRole("button", { name: template }).click();
  await expect(page.locator(".design-sheet")).toBeVisible();
};
const tab = (page: Page, name: string) =>
  page.locator(".design-tabs").getByRole("button", { name, exact: true }).click();
const layers = (page: Page) => page.locator(".design-layer");
const look = (page: Page) =>
  page.locator(".design-sheet canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL());
/** Where the chosen thing is on the screen. */
const held = async (page: Page) => (await page.locator(".design-hold").boundingBox())!;

test.describe("design studio", () => {
  test.beforeEach(async ({ page }) => {
    await serveCity(page, [
      place("Central Mall", "shopping_mall", 1300, 2300),
      place("City Hospital", "hospital", 2900, 2500),
    ]);
    await page.route("https://tiles.openfreemap.org/planet", (route) =>
      route.fulfill({
        json: {
          tilejson: "3.0.0",
          tiles: ["https://tiles.openfreemap.org/area/{z}/{x}/{y}.pbf"],
          maxzoom: 14,
        },
      }),
    );
    await page.route("https://tiles.openfreemap.org/area/**", (route) =>
      route.fulfill({
        contentType: "application/x-protobuf",
        body: Buffer.from(
          layer("transportation", [
            {
              type: 2,
              points: [
                [0, 2800],
                [4096, 2800],
              ],
              properties: { class: "primary" },
            },
          ]),
        ),
      }),
    );
  });

  for (const [name, file] of [
    ["Home for sale", "Sok-Hotel.png"],
    ["Hotel, romdoul", "Sok-Hotel.png"],
    ["Shop, krama", "Sok-Hotel.png"],
    ["Flyer to print", "Sok-Hotel.png"],
  ] as const) {
    test(`the template ${name} opens and saves @layout`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        // The map says so when a colour or a layer is wrong.
        if (message.type() === "error" && /layers|paint/.test(message.text())) {
          errors.push(message.text());
        }
      });
      await start(page, name);
      const saved = page.waitForEvent("download");
      await page.getByRole("button", { name: "Save picture" }).click();
      expect((await saved).suggestedFilename()).toBe(file);
      const audit = await auditTouchSizes(page);
      expect(audit.overflowsSideways).toBe(false);
      expect(audit.smallTargets).toEqual([]);
      expect(audit.smallInputs).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test("words are written, moved, turned and sized, and each step can be undone", async ({
    page,
  }) => {
    await start(page, "Empty page");
    await page.locator(".design-add").getByRole("button", { name: "Text" }).click();
    const empty = await look(page);
    await page.getByRole("textbox", { name: "Words" }).fill("Open today");
    await expect.poll(() => look(page)).not.toBe(empty);

    const before = await held(page);
    const [x, y] = [before.x + before.width / 2, before.y + before.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 40, y - 60, { steps: 5 });
    await page.mouse.up();
    const moved = await held(page);
    expect(moved.x).toBeLessThan(before.x - 25);
    expect(moved.y).toBeLessThan(before.y - 45);

    const corner = (await page
      .locator('.design-grip[data-sx="1"][data-sy="1"][data-grip="corner"]')
      .boundingBox())!;
    const [cx, cy] = [corner.x + corner.width / 2, corner.y + corner.height / 2];
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 60, cy, { steps: 5 });
    await page.mouse.up();
    // The other corner stays; how wide it is follows the larger pull, here down.
    expect((await held(page)).x).toBeCloseTo(moved.x, 0);

    await page.getByLabel("Rotate").fill("30");
    await expect(page.locator(".design-hold")).toHaveAttribute("style", /rotate\(30deg\)/);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.locator(".design-hold")).toHaveAttribute("style", /rotate\(0deg\)/);
    // Until nothing is left to undo, the words among it.
    const undo = page.getByRole("button", { name: "Undo" });
    while (await undo.isEnabled()) await undo.click();
    await tab(page, "Layers");
    await expect(layers(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Redo" }).click();
    await expect(layers(page)).toHaveCount(1);
  });

  test("photos, shapes and icons stack, and the design is there after a reload", async ({
    page,
  }) => {
    await start(page, "Empty page");
    await page
      .locator('input[type="file"][accept="image/*"]')
      .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
    await expect(page.locator(".design-hold")).toBeVisible();
    await tab(page, "Add");
    await page.getByRole("button", { name: "Lotus", exact: true }).click();
    await tab(page, "Add");
    await page.getByRole("button", { name: "coffee", exact: true }).click();
    await tab(page, "Layers");
    await expect(layers(page)).toHaveText(["Icon", "Shape", "Photo or logo"]);
    await page.getByRole("button", { name: "Bring forward: Photo or logo" }).click();
    await expect(layers(page)).toHaveText(["Icon", "Photo or logo", "Shape"]);

    const shown = await look(page);
    await page.getByRole("button", { name: "Hide: Shape" }).click();
    await expect.poll(() => look(page)).not.toBe(shown);
    await page.getByRole("button", { name: "Lock: Icon", exact: true }).click();
    // Kept a moment after the last change.
    await page.waitForTimeout(1_200);
    await page.reload();
    await tab(page, "Layers");
    await expect(layers(page)).toHaveText(["Icon", "Photo or logo", "Shape"]);
    await expect(page.getByRole("button", { name: "Show: Shape" })).toBeVisible();

    await page.getByRole("button", { name: "New or other design" }).click();
    const mine = page.getByRole("button", { name: /^Sok Hotel/ });
    await expect(mine).toHaveCount(1);
    page.on("dialog", (dialog) => void dialog.accept());
    await page.getByRole("button", { name: "Delete Sok Hotel" }).click();
    await expect(mine).toHaveCount(0);
  });

  test("a design file opens again, and another file is refused", async ({ page }) => {
    await start(page, "Shop, krama");
    await tab(page, "Page");
    await page.getByLabel("Size").selectOption("story");
    const saved = page.waitForEvent("download");
    await page.getByRole("button", { name: "Design file" }).click();
    const file = await (await saved).path();
    const made = JSON.parse(readFileSync(file, "utf8"));
    expect(made.design.size).toBe("story");

    await page.goto("/design");
    const opener = page.locator('.design-start input[type="file"]');
    await opener.setInputFiles({
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        '{"design":{"items":[{"type":"image","photo":"https://example.com/a"}]}}',
      ),
    });
    await expect(page.getByText("That is not a design file.")).toBeVisible();
    await opener.setInputFiles({
      name: "good.json",
      mimeType: "application/json",
      buffer: readFileSync(file),
    });
    await tab(page, "Page");
    await expect(page.getByLabel("Size")).toHaveValue("story");
  });

  test("places nearby are chosen and renamed, and a PDF is saved", async ({ page }) => {
    await start(page, "Flyer to print");
    await tab(page, "Place");
    const mall = page.getByRole("checkbox", { name: "Central Mall" });
    await expect(mall).toBeChecked();
    const before = await look(page);
    await mall.uncheck();
    await expect.poll(() => look(page)).not.toBe(before);
    await page.getByLabel("Name on the map").first().fill("AEON");
    const saved = page.waitForEvent("download");
    await page.getByRole("button", { name: "PDF" }).click();
    const file = await saved;
    expect(file.suggestedFilename()).toBe("Sok-Hotel.pdf");
    expect(
      readFileSync(await file.path())
        .subarray(0, 5)
        .toString(),
    ).toBe("%PDF-");
  });

  test("an area map goes on in the studio", async ({ page }) => {
    await page.goto(LINK.replace("/design", "/area"));
    await expect(page.locator(".area-map[data-ready=true]")).toBeVisible({ timeout: 25_000 });
    await page.getByRole("button", { name: "Continue in the Design Studio" }).click();
    await expect(page).toHaveURL(/\/design\?d=/);
    await tab(page, "Layers");
    await expect(layers(page)).toHaveText(["Photo or logo"]);
    await expect(page.getByRole("button", { name: "Unlock: Photo or logo" })).toBeVisible();
  });

  test("templates and panel scroll to their end on a computer", async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 480 });
    await page.goto(LINK);
    for (const selector of [".design-start", ".design-panel"]) {
      const list = page.locator(selector);
      await expect(list).toBeVisible();
      await list.hover({ position: { x: 100, y: 20 } });
      await page.mouse.wheel(0, 20_000);
      const past = () =>
        list.evaluate((el) => el.lastElementChild!.getBoundingClientRect().bottom - innerHeight);
      await expect.poll(past).toBeLessThanOrEqual(0);
      if (selector === ".design-start") {
        await page.getByRole("button", { name: "Shop, krama" }).click();
      }
    }
  });
});
