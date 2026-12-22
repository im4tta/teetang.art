import { inflateRawSync } from "node:zlib";
import type { Page } from "@playwright/test";
import { auditTouchSizes, expect, test } from "./fixtures";
import { serveTiles } from "./plateTiles";

/** Borders ship with the app, so only the terrain needs a stand-in. */
async function openRelief(page: Page, query = "") {
  await serveTiles(page);
  await page.goto(`/relief${query}`);
  await expect(page.locator(".relief-canvas")).toHaveAttribute("data-ready", "true", {
    timeout: 25_000,
  });
}

async function save(page: Page, name: string) {
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 40_000 }),
    page.getByRole("button", { name, exact: true }).click(),
  ]);
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer);
  return { name: download.suggestedFilename(), file: Buffer.concat(chunks) };
}

test.describe("relief map", () => {
  test("opens on Cambodia, closed and ready to print @layout", async ({ page }) => {
    await openRelief(page, "?place=KH&d=192");
    await expect(page.locator(".relief-caption__title")).toContainText("Cambodia");
    await expect(page.locator(".relief-caption__line")).toHaveText(
      "Capital: Phnom Penh • Population: ~17.6 million",
    );
    await expect(page.locator(".relief-caption__title img")).toBeVisible();
    await expect(page.locator(".studio-check")).toHaveAttribute("data-ok", "true", {
      timeout: 30_000,
    });
    expect(await auditTouchSizes(page)).toEqual({
      smallTargets: [],
      smallInputs: [],
      tinyText: [],
      overflowsSideways: false,
    });
    // The map servers are out of reach in tests, and the page neither hides nor credits that.
    await expect(page.getByText("Some map details could not load.")).toBeVisible();
    await expect(page.locator(".relief-credit")).not.toContainText("OpenStreetMap");
  });

  test("finds a province by its Khmer name and cuts the print along its border", async ({
    page,
  }) => {
    await openRelief(page, "?place=KH&d=192");
    await page.getByRole("combobox").fill("សៀមរាប");
    await page.getByRole("option", { name: /Siem Reap/ }).click();
    await expect(page.locator('.relief-canvas[data-place="KH-17"]')).toHaveAttribute(
      "data-ready",
      "true",
      { timeout: 25_000 },
    );
    await expect(page.locator(".relief-caption__title")).toContainText("Siem Reap");

    await page.locator("#relief-width").fill("120");
    await expect(page.locator(".relief-dims")).toContainText("120");
    const stl = await save(page, "Download STL");
    expect(stl.name).toBe("teetang-siem-reap-relief-120mm.stl");
    const triangles = stl.file.readUInt32LE(80);
    expect(triangles).toBeGreaterThan(5_000);
    expect(stl.file.length).toBe(84 + triangles * 50);
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < triangles * 3; k++) {
      const at = 84 + Math.floor(k / 3) * 50 + 12 + (k % 3) * 12;
      for (const axis of [0, 1, 2]) {
        const value = stl.file.readFloatLE(at + axis * 4);
        low[axis] = Math.min(low[axis], value);
        high[axis] = Math.max(high[axis], value);
      }
    }
    // Flat on the bed, with the longest side as asked.
    expect(low[2]).toBeCloseTo(0, 3);
    const longest = Math.max(high[0] - low[0], high[1] - low[1]);
    expect(longest).toBeGreaterThan(118);
    expect(longest).toBeLessThan(121);
  });

  test("an island country prints in one piece, and splits into colours", async ({ page }) => {
    await openRelief(page, "?place=PH&d=192&look=filament");
    await expect(page.locator(".relief-caption__title")).toContainText("Philippines");
    await expect(page.locator(".studio-check")).toHaveAttribute("data-ok", "true", {
      timeout: 30_000,
    });
    const file = await save(page, "Download 3MF");
    expect(file.name).toBe("teetang-philippines-relief-150mm.3mf");
    // First named in the .rels file, then after its own zip header, which holds the deflated size.
    const link = file.file.indexOf("3D/3dmodel.model");
    const start = file.file.indexOf("3D/3dmodel.model", link + 1);
    const packed = file.file.readUInt32LE(start - 12);
    const body = file.file.subarray(start + 16, start + 16 + packed);
    const model = inflateRawSync(body).toString("utf8");
    for (const part of ["Base", "Land", "Water"]) {
      expect(model).toContain(`type="model" name="${part}"`);
    }
  });

  test("your own words go on the picture and in the saved draft", async ({ page }) => {
    await openRelief(page, "?place=JP-13&d=192");
    await page.getByText("Words and flag").click();
    await page.getByLabel("Title").fill("Our Tokyo");
    await expect(page.locator(".relief-caption__title")).toContainText("Our Tokyo");
    const picture = await save(page, "Download picture (PNG)");
    expect(picture.name).toBe("teetang-tokyo-relief.png");
    // 2400 × 3000, from the PNG header.
    expect(picture.file.readUInt32BE(16)).toBe(2400);
    expect(picture.file.readUInt32BE(20)).toBe(3000);
    await page.waitForTimeout(600);
    await page.goto("/relief");
    await expect(page.locator(".relief-caption__title")).toContainText("Our Tokyo", {
      timeout: 25_000,
    });
  });

  test("a city from OpenStreetMap is cut along its own border", async ({ page }) => {
    await page.route(/nominatim\.openstreetmap\.org\/search/, (route) =>
      route.fulfill({
        headers: { "access-control-allow-origin": "*" },
        json: [
          { osm_type: "node", osm_id: 1, name: "A point", geojson: { type: "Point" } },
          {
            osm_type: "relation",
            osm_id: 42,
            name: "Testville",
            display_name: "Testville, Kampong Speu, Cambodia",
            address: { country: "Cambodia", country_code: "kh" },
            extratags: { population: "123456", start_date: "1884-05-01" },
            geojson: {
              type: "Polygon",
              coordinates: [
                [
                  [104.1, 12],
                  [104.25, 11.98],
                  [104.22, 12.1],
                  [104.12, 12.09],
                  [104.1, 12],
                ],
              ],
            },
          },
        ],
      }),
    );
    await openRelief(page, "?place=KH&d=192");
    await page.getByRole("combobox").fill("Testville");
    await page.getByRole("button", { name: /OpenStreetMap/ }).click();
    await page.getByRole("option", { name: /Testville/ }).click();
    await expect(page.locator('.relief-canvas[data-place="R42"]')).toHaveAttribute(
      "data-ready",
      "true",
      { timeout: 25_000 },
    );
    await expect(page.locator(".relief-caption__line")).toHaveText(
      "Population: ~123,000 • Founded: 1884",
    );
    await expect(page.locator(".relief-credit")).toContainText("© OpenStreetMap");
  });

  test("says so when the terrain cannot load, and recovers", async ({ page }) => {
    await page.goto("/relief?place=KH&d=192");
    await expect(page.locator(".relief-error")).toBeVisible({ timeout: 25_000 });
    await serveTiles(page);
    await page.locator(".relief-error").getByRole("button", { name: "Try again" }).click();
    await expect(page.locator(".relief-canvas")).toHaveAttribute("data-ready", "true", {
      timeout: 25_000,
    });
  });
});
