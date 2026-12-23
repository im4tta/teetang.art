import type { Page } from "@playwright/test";
import { serveCity } from "./cityTiles";
import { auditTouchSizes, expect, openEditor, test } from "./fixtures";
import { serveTiles } from "./plateTiles";

async function ready(page: Page) {
  await expect(page.locator(".city-view .relief-canvas")).toHaveAttribute("data-ready", "true", {
    timeout: 25_000,
  });
}
async function openCity(page: Page, query = "") {
  await serveCity(page);
  await page.goto(`/city${query}`);
  await ready(page);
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

test.describe("city layers", () => {
  test("opens on Khan Doun Penh, cut to its border, with a legend @layout", async ({ page }) => {
    await openCity(page);
    await expect(page.locator(".city-heading")).toContainText("Doun Penh");
    await expect(page.locator(".city-heading")).toContainText("cut to its border");
    await expect(page.locator('[data-total="area"] dd')).toHaveText("7.73 km²");
    for (const layer of ["buildings", "streets", "rain", "terrain"])
      await expect(page.locator(`.map-legend [data-legend="${layer}"]`)).toBeVisible();
    // Sources that are down are named, and the rest still shows.
    await expect(page.getByText("Some data did not arrive:")).toBeVisible();

    const audit = await auditTouchSizes(page);
    expect(audit.smallTargets).toEqual([]);
    expect(audit.smallInputs).toEqual([]);
    expect(audit.overflowsSideways).toBe(false);
  });

  test("a commune, a circle, and a second place beside it", async ({ page }) => {
    await openCity(page);
    await page.getByLabel("Commune or sangkat").selectOption({ index: 1 });
    await expect(page.locator(".city-heading h2")).not.toHaveText("Doun Penh");
    await ready(page);
    await page.getByRole("button", { name: "Circle 0.8 km" }).click();
    await expect(page.locator(".city-heading")).toContainText("0.8 km circle");
    await ready(page);
    await expect(page.locator('[data-total="area"] dd')).toHaveText("0.50 km²");

    await page.getByRole("button", { name: "Compare with another place" }).click();
    await page
      .getByRole("group", { name: "Compare with another place" })
      .getByRole("button", { name: "Tuol Kouk" })
      .click();
    await expect(page.getByRole("row", { name: /People per km²/ })).toBeVisible({
      timeout: 25_000,
    });
    await expect(page.locator(".city-heading h2")).toContainText("+ Tuol Kouk");
  });

  test("the walk counts what is near, and layers can be switched off", async ({ page }) => {
    await openCity(page);
    await page.getByRole("button", { name: "15-minute walk" }).click();
    await expect(page.getByRole("row", { name: /Food and drink/ })).toContainText(/[1-9]/);
    await expect(page.locator('.map-legend [data-legend="streets"]')).toContainText(
      "Up to 15 minutes",
    );
    await page.locator('[data-layer="streets"]').getByText("Streets", { exact: true }).click();
    await expect(page.locator('.map-legend [data-legend="streets"]')).toHaveCount(0);
  });

  test("saves a picture and one plate per layer", async ({ page }) => {
    await openCity(page, "?at=11.5617~104.9125~Prampir%20Meakkakra~x~KH-1203");
    const picture = await save(page, "Picture");
    expect(picture.name).toBe("teetang-prampir-meakkakra-layers.png");
    expect([picture.file.readUInt32BE(16), picture.file.readUInt32BE(20)]).toEqual([2400, 3000]);

    await page.locator("summary").filter({ hasText: "3D print" }).click();
    const plates = await save(page, "STL, one file per plate");
    const names = plates.file.toString("latin1").match(/0\d-\w+\.stl/g);
    expect([...new Set(names)]).toEqual([
      "01-terrain.stl",
      "02-rain.stl",
      "03-streets.stl",
      "04-green.stl",
      "05-buildings.stl",
    ]);
  });

  test("says so when the city does not arrive", async ({ page }) => {
    await serveTiles(page);
    await page.goto("/city");
    await expect(page.getByRole("alert")).toContainText("did not arrive", { timeout: 25_000 });
    await serveCity(page);
    await page.getByRole("button", { name: "Try again" }).click();
    await ready(page);
  });
});

test.describe("legends", () => {
  test("hiding the legend on one map hides it on the others", async ({ page }) => {
    await serveTiles(page);
    await page.goto("/plate?lat=12.0333&lon=104.1667&km=10&style=elevation&slp=1");
    const elevation = page.locator('.map-legend [data-legend="elevation"]');
    await expect(elevation).toContainText("above the sea", { timeout: 25_000 });
    await expect(elevation).toContainText("Height line every");
    await expect(page.locator('.map-legend [data-legend="slope"] li')).toHaveCount(4);
    await page.getByRole("button", { name: "Hide legend" }).click();
    await expect(elevation).toBeHidden();

    await page.goto("/relief?place=KH&look=data&m=pop");
    const show = page.getByRole("button", { name: "Show legend" });
    await expect(show).toBeVisible({ timeout: 25_000 });
    await expect(page.locator('.map-legend [data-legend="figure"]')).toBeHidden();
    await show.click();
    await expect(page.locator('.map-legend [data-legend="figure"]')).toContainText(/Population/);
  });

  test("both studios name their filaments", async ({ page }) => {
    await serveTiles(page);
    for (const [path, group] of [
      ["/plate/studio", "bands"],
      ["/relief/studio", "filaments"],
    ]) {
      await page.goto(path);
      await expect(page.locator(`.map-legend [data-legend="${group}"]`)).toBeVisible({
        timeout: 25_000,
      });
    }
  });

  test("the poster's legend waits to be asked for on a phone", async ({ page }) => {
    await openEditor(page);
    const legend = page.locator(".map-legend--poster");
    await expect(legend.locator('[data-legend="map-0"]')).toBeHidden();
    await legend.getByRole("button", { name: "Show legend" }).click();
    await expect(legend.locator('[data-legend="map-0"]')).toContainText("Main roads");
  });
});
