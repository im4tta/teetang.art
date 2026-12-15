import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { serveTiles } from "./plateTiles";
import { encodeTracks } from "../../src/features/plate/routes";

test.use({
  launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
});

// The mock mountain: 1,500 m at the centre of the default plate, a 200 m plain, 3 km wide. A walk from
// 4.4 km west of the summit straight up to it climbs about 1,150 m, mostly at 15-40%, and meets no
// streams (the slopes run outward, so water never gathers).
const SUMMIT = { lat: 12.0333, lon: 104.1667 };
const WEST = SUMMIT.lon - 0.0395;
const climb = encodeTracks([
  Array.from({ length: 21 }, (_, k): [number, number] => [
    SUMMIT.lat,
    WEST + ((SUMMIT.lon - WEST) * k) / 20,
  ]),
]);

async function openPlate(page: Page, query: string) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await serveTiles(page);
  await page.goto(`/plate?lat=${SUMMIT.lat}&lon=${SUMMIT.lon}&km=10&${query}`);
  await expect(page.locator(".plate-canvas")).toHaveAttribute("data-ready", "true", {
    timeout: 20_000,
  });
}

const trailLink = `rt=${encodeURIComponent(climb)}&tr=1&cc=KH&name=Phnom+Aural`;
const number = (text: string) => Number(text.replace(/[^\d.]/g, ""));

test.describe("hiking view", () => {
  test("sums up the climb on the stage and in the trail sheet", async ({ page }) => {
    await openPlate(page, trailLink);
    const pill = page.getByRole("button", { name: "Open the trail details" });
    await expect(pill).toBeVisible();
    // About 4.4 km and about 1,150 m of climbing.
    const [km, metres] = (await pill.innerText()).match(/([\d.]+) km · \+([\d,]+) m/)!.slice(1);
    expect(Number(km)).toBeGreaterThan(4.2);
    expect(Number(km)).toBeLessThan(4.6);
    expect(number(metres)).toBeGreaterThan(1100);
    expect(number(metres)).toBeLessThan(1200);

    await pill.click();
    const sheet = page.getByRole("dialog", { name: "Trail details" });
    await expect(sheet.getByTestId("trail-length")).toContainText(km);
    await expect(sheet.getByTestId("trail-ascent")).toContainText("+");
    // Naismith: 4.4 km / 5 km/h plus 1,150 m / 600 m per hour, about 2 h 50 min.
    const time = await sheet.getByTestId("trail-time").innerText();
    const [h, m] = time
      .match(/(\d+) h (\d+) min/)!
      .slice(1)
      .map(Number);
    expect(h * 60 + m).toBeGreaterThan(160);
    expect(h * 60 + m).toBeLessThan(185);
    // It is all uphill.
    const up = number(await sheet.locator("[data-part=up] .trail-bar__value").innerText());
    const down = number(await sheet.locator("[data-part=down] .trail-bar__value").innerText());
    expect(up).toBeGreaterThan(4);
    expect(down).toBe(0);
  });

  test("lists the places along the way, and finds no streams on a hillside of cones", async ({
    page,
  }) => {
    await openPlate(page, trailLink);
    await page.getByRole("button", { name: "Open the trail details" }).click();
    const points = page.getByRole("dialog", { name: "Trail details" }).locator(".trail-points li");
    await expect(points.first()).toContainText("Start");
    await expect(points.last()).toContainText("Finish");
    // 37% at its worst: steep ground is marked, with its gradient.
    await expect(page.locator(".trail-points li[data-kind=steep]").first()).toContainText(
      /\d+% gradient/,
    );
    await expect(page.locator(".trail-points li[data-kind=water]")).toHaveCount(0);
    // The same places are labelled on the plate itself.
    await expect(page.locator(".plate-canvas")).toHaveAttribute(
      "data-route-tags",
      String(await points.count()),
    );
  });

  test("warns about landmines in Cambodia, and only there", async ({ page }) => {
    await openPlate(page, trailLink);
    await page.getByRole("button", { name: "Open the trail details" }).click();
    const sheet = page.getByRole("dialog", { name: "Trail details" });
    await expect(sheet).toContainText("landmines and unexploded ordnance");
    await expect(sheet).toContainText("rainy season");
    await expect(sheet).toContainText("not from a survey of the trail");
    await page.locator(".plate-sheet__header button").click();

    // The same walk in another country: the general note stays, the Cambodian advice goes.
    await openPlate(page, `rt=${encodeURIComponent(climb)}&tr=1&cc=FR&name=Elsewhere`);
    await page.getByRole("button", { name: "Open the trail details" }).click();
    const other = page.getByRole("dialog", { name: "Trail details" });
    await expect(other).toContainText("not from a survey of the trail");
    await expect(other).not.toContainText("landmines");
  });

  test("the Hiking view switch is in the route sheet and in the link", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openPlate(page, `rt=${encodeURIComponent(climb)}&cc=KH`);
    await expect(page.getByRole("button", { name: "Open the trail details" })).toHaveCount(0);

    await page.getByRole("button", { name: "Route & pins" }).click();
    await page.getByRole("checkbox", { name: /Hiking view/ }).check();
    await page.locator(".plate-sheet__header button").click();
    await expect(page.getByRole("button", { name: "Open the trail details" })).toBeVisible();

    await page.getByRole("button", { name: "Download", exact: true }).click();
    await page.locator(".plate-download[data-kind=link]").click();
    const link = new URL(await page.evaluate(() => navigator.clipboard.readText()));
    expect(link.searchParams.get("tr")).toBe("1");
  });

  test("a plate without a route has no trail", async ({ page }) => {
    await openPlate(page, "tr=1");
    await expect(page.getByRole("button", { name: "Open the trail details" })).toHaveCount(0);
  });
});

test.describe("hiking view on a computer", () => {
  test.use({ viewport: { width: 1300, height: 820 }, isMobile: false, hasTouch: false });

  test("the cards sit over the plate instead of a sheet", async ({ page }) => {
    await openPlate(page, trailLink);
    const dock = page.locator(".trail-dock");
    await expect(dock).toBeVisible();
    await expect(dock.getByTestId("trail-length")).toBeVisible();
    await expect(dock.locator(".trail-points li").first()).toContainText("Start");
    await expect(page.getByRole("button", { name: "Open the trail details" })).toBeHidden();
    // The overlay leaves the controls beside the plate usable.
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeVisible();
  });
});

test.describe("mountains to hike", () => {
  test("Explore lists Cambodia's mountains first, and opens one", async ({ page }) => {
    await openPlate(page, "");
    await page.getByRole("button", { name: "Explore" }).click();
    const hikes = page.getByRole("region", { name: "Mountains to hike" });
    await expect(hikes).toBeVisible();
    const names = await hikes.locator(".plate-explore-card__open strong").allInnerTexts();
    expect(names).toEqual(["Phnom Aural", "Phnom Samkos", "Bokor Mountain", "Phnom Kulen"]);
    // Each place appears once: the Cambodia list below has the rest.
    await expect(
      page.locator(".plate-explore-card__open strong", { hasText: "Phnom Samkos" }),
    ).toHaveCount(1);

    await hikes.locator(".plate-explore-card__open", { hasText: "Phnom Samkos" }).click();
    await expect(page.locator(".plate-place__name")).toHaveText("Phnom Samkos");
  });
});
