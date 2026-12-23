import { expect, test as plain } from "@playwright/test";
import { test } from "./fixtures";

plain.describe("language", () => {
  const cases = [
    ["English elsewhere", "en-US", "America/New_York", "en"],
    ["English for languages we do not have", "fr-FR", "Europe/Paris", "en"],
    ["Khmer for a phone in Khmer", "km-KH", "America/New_York", "km"],
    ["Khmer in Cambodia, whatever the phone speaks", "en-US", "Asia/Phnom_Penh", "km"],
  ] as const;
  for (const [name, locale, timezoneId, lang] of cases) {
    plain(name, async ({ browser }) => {
      const context = await browser.newContext({ locale, timezoneId });
      const page = await context.newPage();
      await page.route(
        (url) => !["localhost", "127.0.0.1"].includes(url.hostname),
        (route) => route.abort(),
      );
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator(".home-hero-title")).toContainText(
        lang === "km" ? "ទីក្រុងរបស់អ្នក" : "Your city",
      );
      // The page brings its own words; a forgotten one would show as its key.
      expect(await page.locator("body").innerText()).not.toMatch(/\b(home|city|updates)\.[a-z]/i);
      // A guess is not kept, a choice is.
      const kept = () => page.evaluate(() => localStorage.getItem("teetangart.lang"));
      expect(await kept()).toBeNull();
      await page.locator(".home-lang-toggle:visible").click();
      const other = lang === "km" ? "en" : "km";
      await expect(page.locator("html")).toHaveAttribute("lang", other);
      await page.goto("/relief");
      await expect(page.locator("html")).toHaveAttribute("lang", other);
      expect(await kept()).toBe(other);
      await page.goto(`/?lang=${lang}`);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await context.close();
    });
  }
});

test.describe("type your city", () => {
  test("a famous city opens at once, from its own file", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (request) => asked.push(request.url()));
    await page.goto("/");
    const field = page.locator(".home-search input");
    await field.fill("vien");
    await expect(page.locator(".home-search__found a")).toHaveText([/Vienna.*Innere Stadt/]);
    await field.fill("sao paulo");
    await field.press("Enter");
    await expect(page).toHaveURL(/\/city/);
    await expect(page.locator(".plate-page, main").first()).toContainText("Sé");
    await expect(page.locator("[data-ready=true]")).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('.city-totals [data-total="buildings"] dd')).toHaveText(/\d/);
    expect(asked.filter((url) => url.includes("/cities/"))).toHaveLength(1);
    expect(asked.filter((url) => /overturemaps|nominatim|\/api\/raster/.test(url))).toEqual([]);
  });

  test("anywhere else is looked up, and a failure is said", async ({ page }) => {
    await page.goto("/");
    const field = page.locator(".home-search input");
    await field.fill("Kampong Nowhere");
    await field.press("Enter");
    await expect(page.locator(".home-search__note")).toContainText("did not answer");

    const ring = [
      [105.0, 12.0],
      [105.02, 12.0],
      [105.02, 12.02],
      [105.0, 12.02],
      [105.0, 12.0],
    ];
    await page.route(/nominatim.*search/, (route) =>
      route.fulfill({
        json: [
          {
            osm_type: "relation",
            osm_id: 42,
            lat: "12.01",
            lon: "105.01",
            name: "Nowhere",
            display_name: "Nowhere, Kampong, Cambodia",
            category: "boundary",
            type: "administrative",
            boundingbox: ["12", "12.02", "105", "105.02"],
            address: { country_code: "kh" },
            namedetails: { name: "Nowhere" },
            geojson: { type: "Polygon", coordinates: [ring] },
          },
        ],
      }),
    );
    await field.press("Enter");
    const hit = page.locator(".home-search__found a");
    await expect(hit).toHaveCount(1);
    await expect(hit).toHaveAttribute("href", /^\/city\?.*R42/);
  });

  test("fits a phone, with room for a finger", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");
    await page.locator(".home-search input").fill("par");
    await expect(page.locator(".home-search__found a")).toHaveCount(3);
    const small = await page
      .locator(".home-search :is(a, button, input), .home-nav-container > button")
      .evaluateAll((all) =>
        all
          .map((element) => ({ box: element.getBoundingClientRect(), name: element.className }))
          .filter(({ box }) => box.width && (box.height < 44 || box.width < 44))
          .map(({ box, name }) => `${name} ${box.width}x${box.height}`),
      );
    expect(small).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
  });
});
