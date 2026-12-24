import { auditTouchSizes, expect, test } from "./fixtures";

/** A bare map style and a road with one bend, in place of the real services. */
test.beforeEach(async ({ page }) => {
  await page.route("https://tiles.openfreemap.org/styles/liberty", (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: {},
        layers: [{ id: "back", type: "background", paint: { "background-color": "#e8e4dc" } }],
      },
    }),
  );
  await page.route("https://router.project-osrm.org/**", (route) =>
    route.fulfill({
      json: {
        code: "Ok",
        routes: [
          {
            legs: [
              {
                steps: [
                  { name: "Street 51", distance: 1112, maneuver: { type: "depart" } },
                  {
                    name: "Street 154",
                    distance: 1090,
                    maneuver: { type: "turn", modifier: "right" },
                  },
                  { name: "Street 154", distance: 0, maneuver: { type: "arrive" } },
                ],
              },
            ],
            geometry: {
              coordinates: [
                [104.92, 11.55],
                [104.92, 11.56],
                [104.93, 11.56],
              ],
            },
          },
        ],
      },
    }),
  );
});

const LINK = "/shop?s=11.56,104.93&f=11.55,104.92&n=Sok+Coffee&l=Central+Market&p=012345678";

test.describe("shop directions", () => {
  test("a link opens its map, and saves a card @layout", async ({ page }) => {
    await page.goto(LINK);
    await expect(page.locator(".shop-map[data-ready=true]")).toBeVisible({ timeout: 25_000 });
    await expect(page.locator(".shop-pin__label")).toHaveText(["Central Market", "Sok Coffee"]);
    await expect(page.locator(".shop-status")).toHaveText("From Central Market · 2.2 km by road");
    for (const pin of await page.locator(".shop-pin__dot").all())
      await expect(pin).toBeInViewport();
    await expect(page.getByRole("link", { name: "Open in Google Maps" })).toHaveAttribute(
      "href",
      /destination=11\.560000,104\.930000/,
    );
    await page.getByRole("button", { name: "3D" }).click();
    await expect(page).toHaveURL(/view=3d/);
    const saved = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save card" }).click();
    expect((await saved).suggestedFilename()).toBe("shop-directions.png");

    const audit = await auditTouchSizes(page);
    expect(audit.overflowsSideways).toBe(false);
    expect(audit.smallInputs).toEqual([]);
  });

  test("previews the way, naming the streets and the turns @layout", async ({ page }) => {
    await page.goto(LINK);
    await page.getByRole("button", { name: "Preview the way" }).click();
    const said = page.locator(".shop-guide");
    await expect(said).toContainText("Turn right · Street 154");
    await expect(said).toContainText("Street 51");
    await page.getByRole("button", { name: "Drive" }).click();
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save card" })).toBeDisabled();
    const audit = await auditTouchSizes(page);
    expect(audit.overflowsSideways).toBe(false);
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(said).toHaveCount(0);
    // Back to the whole way, with both ends in view.
    for (const pin of await page.locator(".shop-pin__dot").all())
      await expect(pin).toBeInViewport();
  });

  test("takes a pasted Google Maps link", async ({ page }) => {
    await page.goto("/shop");
    const save = page.getByRole("button", { name: "Save card" });
    await expect(save).toBeDisabled();
    await page
      .getByRole("searchbox")
      .fill("https://www.google.com/maps/place/x/@11.5,104.9,15z/data=!3d11.56!4d104.93");
    await expect(page).toHaveURL(/s=11\.560000%2C104\.930000/);
    await expect(save).toBeEnabled();
  });
});
