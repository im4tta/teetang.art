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

/** The XML model inside a 3MF. */
function readModel(file: Buffer): string {
  // First named in the .rels file, then after its own zip header, which holds the deflated size.
  const link = file.indexOf("3D/3dmodel.model");
  const start = file.indexOf("3D/3dmodel.model", link + 1);
  const packed = file.readUInt32LE(start - 12);
  const body = file.subarray(start + 16, start + 16 + packed);
  return inflateRawSync(body).toString("utf8");
}

/** Edges of each part of a 3MF that lack a partner running the other way. */
function openEdges(model: string): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [, name, mesh] of model.matchAll(
    /<object [^>]*name="([^"]*)"[^>]*>(.*?)<\/object>/gs,
  )) {
    const edges = new Map<string, number>();
    for (const [, ...v] of mesh.matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)) {
      for (let i = 0; i < 3; i++) {
        const [a, b] = [Number(v[i]), Number(v[(i + 1) % 3])];
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1));
      }
    }
    result[name] = [...edges.values()].filter((sum) => sum !== 0).length;
  }
  return result;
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
    // The outline may end up to a grid cell short of the full length.
    await expect(page.locator(".relief-dims")).toContainText(/\b1(19|20)\b/);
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
    const model = readModel(file.file);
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

  test("text stays readable after the editor's styles have loaded", async ({ page }) => {
    await serveTiles(page);
    await page.goto("/");
    // The home page fetches the editor in the background; its styles stay on the page.
    await page.waitForFunction(
      () =>
        [...document.styleSheets].some((sheet) =>
          [...sheet.cssRules].some((rule) => rule.cssText.startsWith(".app-shell")),
        ),
      undefined,
      { timeout: 20_000 },
    );
    await page.locator('.home-hero-actions a[href="/relief"]').click();
    await expect(page.locator(".relief-canvas")).toHaveAttribute("data-ready", "true", {
      timeout: 30_000,
    });
    await page.locator("details:not([open]) > summary").first().click();
    // Contrast of every label and field against the panel or its own background.
    const faint = await page.evaluate(() => {
      const parse = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number);
      const light = ([r, g, b]: number[]) =>
        [r, g, b]
          .map((v) => v / 255)
          .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          .reduce((sum, v, k) => sum + v * [0.2126, 0.7152, 0.0722][k], 0);
      const ground = (element: Element | null): number[] => {
        for (let at = element; at; at = at.parentElement) {
          const color = parse(getComputedStyle(at).backgroundColor);
          if (color.length === 3 || color[3] > 0.9) return color;
        }
        return [255, 255, 255];
      };
      return [
        ...document.querySelectorAll(
          ".studio-panel :is(label, legend, summary, output, .plate-note, input[type=text])",
        ),
      ]
        .map((element) => {
          const a = light(parse(getComputedStyle(element).color));
          const b = light(ground(element));
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          const back = light(ground(element));
          return { text: element.textContent || element.className, ratio, back };
        })
        .filter(({ ratio, back }) => ratio < 4.5 || back < 0.5);
    });
    expect(faint).toEqual([]);
  });

  test("the 3D Studio edits the same map and prints it", async ({ page }) => {
    test.setTimeout(90_000);
    await openRelief(page, "?place=KH-17&d=192");
    await page.getByRole("link", { name: "Edit in the 3D Studio" }).click();
    await expect(page).toHaveURL(/\/relief\/studio$/);
    const canvas = page.locator(".studio-canvas");
    await expect(canvas).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
    await expect(page.locator(".plate-place__name")).toHaveText("Siem Reap");

    await page.locator("#rs-trim-high").fill("0.3");
    await page.locator("#rs-smooth").fill("2");
    await page.locator(".studio-bands input[type=color]").last().fill("#ff8800");
    await page.locator("summary", { hasText: "Underneath" }).click();
    await page.getByLabel("Message under the base").fill("Siem Reap");
    await page.getByLabel("QR code to this map").check();
    await expect(page.locator(".studio-check")).toHaveAttribute("data-ok", "true", {
      timeout: 30_000,
    });
    const threeMf = await save(page, "Download 3MF");
    expect(threeMf.name).toBe("teetang-siem-reap-relief-150mm.3mf");
    // Still closed after the engraving.
    expect(openEdges(readModel(threeMf.file))).toMatchObject({ Base: 0, Land: 0 });
    const stl = await save(page, "Download STL");
    // A binary STL: 84 bytes, then 50 per triangle.
    expect((stl.file.length - 84) / 50).toBe(stl.file.readUInt32LE(80));

    await page.getByRole("button", { name: "Height", exact: true }).click();
    await expect(page.getByText("Starts on the bed")).toBeVisible();
    await expect(canvas).toHaveAttribute("data-ready", "true");

    // The relief page opens with the Studio's changes.
    await page.getByRole("link", { name: "Back to the relief map" }).click();
    await expect(page.locator(".relief-canvas")).toHaveAttribute("data-ready", "true", {
      timeout: 30_000,
    });
    const saved = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("teetangart.relief.v1") ?? "{}"),
    );
    expect(saved).toMatchObject({ place: "KH-17", trimHigh: 0.3, smooth: 2, split: "height" });
    expect(saved.colors).toContain("ff8800");
  });
});
