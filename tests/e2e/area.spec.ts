import type { Page } from "@playwright/test";
import { layer, serveCity, type Feature } from "./cityTiles";
import { auditTouchSizes, expect, test } from "./fixtures";

// The middle of a tile, so that a radius of 1 km asks for this one alone.
const TILES = 2 ** 14;
const LON = (12967.5 / TILES) * 360 - 180;
const LAT = (Math.atan(Math.sinh(Math.PI * (1 - (2 * 7663.5) / TILES))) * 180) / Math.PI;
const LINK = `/area?c=${LAT.toFixed(6)},${LON.toFixed(6)}&n=Vue+Test&t=SURROUNDED&w=by+Life&b=Minutes+away&r=1`;

const place = (name: string, category: string, x: number, y: number): Feature => ({
  type: 1,
  points: [[x, y]],
  properties: { id: name, "@name": name, basic_category: category, confidence: 1 },
});

async function open(page: Page, look = "night") {
  await page.goto(`${LINK}&look=${look}`);
  await expect(page.locator(".area-map[data-ready=true]")).toBeVisible({ timeout: 25_000 });
}

/** What is drawn over the map. */
const picture = (page: Page) =>
  page.locator(".area-map__words").evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const logo = { name: "logo.png", mimeType: "image/png", buffer: PNG };

test.describe("area map", () => {
  test.beforeEach(async ({ page }) => {
    await serveCity(page, [
      place("Central Mall", "shopping_mall", 1300, 2300),
      place("City Hospital", "hospital", 2900, 2500),
      place("Mall far away", "shopping_mall", 4000, 4000),
    ]);
    const streets = Buffer.from(
      layer("transportation_name", [
        {
          type: 2,
          points: [
            [0, 2800],
            [2000, 2800],
            [4096, 2800],
          ],
          properties: { class: "primary", "name:latin": "Norodom Boulevard (Street 41)" },
        },
      ]),
    );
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
      route.fulfill({ contentType: "application/x-protobuf", body: streets }),
    );
  });

  test("finds the main places in the radius and saves a picture @layout", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("checkbox", { name: "Central Mall" })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: "City Hospital" })).toBeChecked();
    await expect(page.getByText("Mall far away")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Main places (2)" })).toBeVisible();

    const saved = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save picture" }).click();
    expect((await saved).suggestedFilename()).toBe("area-map.png");

    const audit = await auditTouchSizes(page);
    expect(audit.overflowsSideways).toBe(false);
    expect(audit.smallInputs).toEqual([]);
  });

  test("keeps what was hidden, renamed, moved or given a logo", async ({ page }) => {
    await open(page);
    await page.getByRole("checkbox", { name: "City Hospital" }).uncheck();
    const row = page.locator(".area-row", { has: page.getByLabel("Central Mall") });
    await row.getByLabel("Name on the map").fill("AEON");
    const before = await picture(page);
    await row.getByLabel("Add a logo or photo").setInputFiles(logo);
    await expect(row.getByRole("button", { name: "Remove the logo" })).toBeVisible();
    await expect.poll(() => picture(page)).not.toBe(before);
    await page.getByLabel("Add a photo of the building").setInputFiles(logo);

    // The mall is 748 units left of the middle and 252 under it, of 2048 to the tile's edge.
    await page.locator(".area-map").scrollIntoViewIfNeeded();
    const box = (await page.locator(".area-map").boundingBox())!;
    const unit = (box.width * 442) / 1080 / (1000 / (40_030_173 * Math.cos((LAT * Math.PI) / 180)));
    const x = box.x + box.width / 2 - (748 / 4096 / TILES) * unit;
    const y = box.y + (box.height * 478) / 1080 + (252 / 4096 / TILES) * unit;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 30, y - 40, { steps: 4 });
    await page.mouse.up();

    const kept = () =>
      page.evaluate(() => {
        const { edits } = JSON.parse(localStorage.getItem("teetangart.area.v1") ?? '{"edits":{}}');
        const mall = edits["Central Mall"] ?? {};
        return [mall.name, mall.dx > 0, mall.dy < 0, Boolean(edits.me?.photo)];
      });
    await expect.poll(kept).toEqual(["AEON", true, true, true]);

    await page.reload();
    await expect(page.getByRole("checkbox", { name: "City Hospital" })).not.toBeChecked();
    await expect(page.getByLabel("Name on the map").first()).toHaveValue("AEON");
    await expect(page.getByRole("button", { name: "Remove the logo" })).toBeVisible();
  });

  for (const look of ["lotus", "romdoul", "light", "krama"]) {
    test(`the ${look} style draws the places and saves a picture @layout`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await open(page, look);
      await expect(page.getByRole("checkbox", { name: "Central Mall" })).toBeChecked();
      const before = await picture(page);
      await page.getByRole("checkbox", { name: "Central Mall" }).uncheck();
      await expect.poll(() => picture(page)).not.toBe(before);
      await page.getByRole("checkbox", { name: "City Hospital" }).uncheck();
      await page.getByLabel("Add a photo of the building").setInputFiles(logo);
      const saved = page.waitForEvent("download");
      await page.getByRole("button", { name: "Save picture" }).click();
      expect((await saved).suggestedFilename()).toBe("area-map.png");
      expect((await auditTouchSizes(page)).overflowsSideways).toBe(false);
      expect(errors).toEqual([]);
    });
  }

  test("kinds of places and parts of the map can be hidden, and stay so in the link", async ({
    page,
  }) => {
    await open(page);
    const parts = page.getByRole("group", { name: "Show and hide" });
    const button = (name: string) => parts.getByRole("button", { name, exact: true });
    await expect(button("Malls")).toHaveAttribute("aria-pressed", "true");
    for (const name of ["Malls", "Distance rings", "Street names", "Houses"]) {
      const before = await picture(page);
      await button(name).click();
      await expect(button(name)).toHaveAttribute("aria-pressed", "false");
      // Houses are part of the ground, which is a canvas of its own.
      if (name !== "Houses") await expect.poll(() => picture(page)).not.toBe(before);
    }
    await expect(page.getByRole("checkbox", { name: "Central Mall" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Main places (1)" })).toBeVisible();
    await expect(page).toHaveURL(/hide=mall%2Crings%2Cstreets%2Cbuildings/);

    await page.reload();
    await expect(button("Malls")).toHaveAttribute("aria-pressed", "false");
    await button("Malls").click();
    await expect(page.getByRole("checkbox", { name: "Central Mall" })).toBeChecked();
    await expect(page).toHaveURL(/hide=rings%2Cstreets%2Cbuildings/);
  });

  test("a kind that is off by itself is shown at a tap", async ({ page }) => {
    await serveCity(page, [
      place("Vue Test Hotel", "hotel", 2048, 2060),
      place("Other Hotel", "hotel", 2900, 2500),
    ]);
    await open(page);
    const hotels = page.getByRole("button", { name: "Hotels", exact: true });
    await expect(hotels).toHaveAttribute("aria-pressed", "false");
    await hotels.click();
    await expect(hotels).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("checkbox", { name: "Other Hotel" })).toBeChecked();
  });

  for (const path of ["/area", "/shop"]) {
    test(`the menu of ${path} scrolls to its end beside the map on a computer`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1000, height: 560 });
      await page.goto(path);
      const panel = page.locator(".shop-panel");
      await expect(panel).toBeVisible();
      await panel.hover({ position: { x: 190, y: 20 } });
      await page.mouse.wheel(0, 20_000);
      const past = () =>
        panel.evaluate((el) => el.lastElementChild!.getBoundingClientRect().bottom - innerHeight);
      await expect.poll(past).toBeLessThanOrEqual(0);
    });
  }

  test("a code for directions can be left out, and stays out in the link", async ({ page }) => {
    await open(page, "krama");
    const box = page.getByRole("checkbox", { name: "QR code for directions" });
    await expect(box).toBeChecked();
    await expect(page.getByRole("checkbox", { name: "Central Mall" })).toBeChecked();
    const before = await picture(page);
    await box.uncheck();
    await expect(page).toHaveURL(/qr=0/);
    await expect.poll(() => picture(page)).not.toBe(before);
    await page.getByRole("button", { name: "Lotus" }).click();
    await expect(box).toHaveCount(0);
  });

  test("a project is not its own neighbour, and rivals are off at first", async ({ page }) => {
    await serveCity(page, [
      place("Vue Test Hotel", "hotel", 2048, 2060),
      place("Other Hotel", "hotel", 2900, 2500),
      place("Central Mall", "shopping_mall", 1300, 2300),
    ]);
    await open(page);
    await expect(page.getByRole("checkbox", { name: "Central Mall" })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: "Vue Test Hotel" })).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: "Other Hotel" })).not.toBeChecked();
  });

  test("opens as a lotus, and the style is in the link", async ({ page }) => {
    await page.goto(LINK);
    await expect(page.getByRole("button", { name: "Lotus" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByRole("button", { name: "City of light" }).click();
    await expect(page).toHaveURL(/look=light/);
  });

  test("a tap places the project, and the map works without the list", async ({ page }) => {
    await page.route("https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/**", (r) =>
      r.abort(),
    );
    await open(page);
    await expect(page.getByText("The places did not arrive.")).toBeVisible();
    const before = page.url();
    await page.getByRole("button", { name: "Tap the map to place it" }).click();
    await page.locator(".area-map").click({ position: { x: 60, y: 160 } });
    await expect.poll(() => page.url()).not.toBe(before);
    await page.getByRole("button", { name: "Classic day" }).click();
    await expect(page).toHaveURL(/look=day/);
  });

  test("the shop page opens it at the shop", async ({ page }) => {
    await page.goto("/shop?s=11.56,104.93&n=Sok+Coffee");
    await page.getByRole("link", { name: "Map of what is nearby" }).click();
    await expect(page).toHaveURL(/\/area\?c=11\.560000%2C104\.930000&n=Sok\+Coffee/);
    await expect(page.getByLabel("Project or shop name")).toHaveValue("Sok Coffee");
  });
});
