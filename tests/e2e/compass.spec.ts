import type { Locator, Page } from "@playwright/test";
import { northMark, northOf, northSpot } from "../../src/features/compass/north";
import { serveCity } from "./cityTiles";
import { expect, openEditor, openSheet, test } from "./fixtures";
import { serveTiles } from "./plateTiles";

const angleOf = async (compass: Locator) =>
  Number(await compass.locator("[data-north]").getAttribute("data-north"));

/** Turns the map with the keyboard, then brings north back with the compass. */
async function turnAndReset(page: Page) {
  const canvas = page.locator("canvas[data-ready]");
  await expect(canvas).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const compass = page.locator(".map-compass");
  await compass.click();
  await expect.poll(() => angleOf(compass)).toBeCloseTo(0, 0);
  await canvas.focus();
  // The camera goes round to the right, so north swings to the right.
  for (let k = 0; k < 3; k++) await page.keyboard.press("ArrowRight");
  await expect.poll(() => angleOf(compass)).toBeGreaterThan(30);
  expect(await angleOf(compass)).toBeLessThan(80);
  await compass.click();
  await expect.poll(() => angleOf(compass)).toBeCloseTo(0, 0);
}

test.describe("compass", () => {
  test("north follows the camera, and the needle follows north", () => {
    // Straight down, turned so that east is up: north is to the left.
    const camera = (elements: number[]) => ({ matrixWorld: { elements }, updateMatrixWorld() {} });
    const down = (right: number[]) => [...right, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1];
    expect(northOf(camera(down([1, 0, 0])))).toBe(0);
    expect(northOf(camera(down([0, 0, 1])))).toBe(-90);
    expect(northMark(90).letter[0]).toBeCloseTo(0.68);
    // A logo in the first corner sends the arrow to the other one.
    expect(northSpot(1000, 1500, "rectangle").x).toBeLessThan(500);
    expect(northSpot(1000, 1500, "rectangle", [[0.08, 0.05]]).x).toBeGreaterThan(500);
  });

  test("turns with the plate, the relief map and the city", async ({ page }) => {
    test.setTimeout(90_000);
    await serveCity(page);
    await serveTiles(page);
    for (const path of ["/plate?lat=12.0333&lon=104.1667&km=10", "/relief?place=KH", "/city"]) {
      await page.goto(path);
      await turnAndReset(page);
    }
  });

  test("brings north back exactly while the map still glides", async ({ page }) => {
    await serveCity(page);
    await serveTiles(page);
    for (const path of ["/plate?lat=12.0333&lon=104.1667&km=10", "/relief?place=KH"]) {
      await page.goto(path);
      const canvas = page.locator("canvas[data-ready]");
      await expect(canvas).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
      // A flick, and a tap on the compass before the map has come to rest.
      await canvas.evaluate((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        const send = (type: string, along: number) =>
          element.dispatchEvent(
            new PointerEvent(type, {
              pointerId: 1,
              pointerType: "mouse",
              button: type === "pointermove" ? -1 : 0,
              buttons: 1,
              bubbles: true,
              clientX: left + width * along,
              clientY: top + height / 2,
            }),
          );
        element.setPointerCapture = () => {};
        element.releasePointerCapture = () => {};
        send("pointerdown", 0.3);
        send("pointermove", 0.6);
        send("pointerup", 0.6);
        document.querySelector<HTMLElement>(".map-compass")?.click();
      });
      await page.waitForTimeout(1500);
      expect(Math.abs(await angleOf(page.locator(".map-compass")))).toBeLessThan(0.2);
    }
  });

  test("the arrow in pictures is remembered for every 3D map", async ({ page }) => {
    await serveCity(page);
    await page.goto("/city");
    const arrow = page.getByLabel("North arrow in pictures");
    await expect(arrow).toBeChecked();
    await arrow.locator("..").click();
    await expect(arrow).not.toBeChecked();
    await page.goto("/relief?place=KH");
    await expect(page.getByLabel("North arrow in pictures")).not.toBeChecked();
  });

  test("the place lists can be read on a dark screen", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await serveCity(page);
    await page.goto("/city");
    const list = page.getByLabel("Commune or sangkat");
    await expect(list).toBeVisible();
    for (const target of [list, list.locator("option").first()])
      await expect(target).toHaveCSS("color", "rgb(241, 237, 228)");
  });
});

test("a poster carries a north arrow when asked", async ({ page }) => {
  await openEditor(page);
  await expect(page.locator(".poster-north")).toHaveCount(0);
  await openSheet(page, "text");
  await page.locator('input[name="showNorth"]').evaluate((box: HTMLInputElement) => box.click());
  await expect(page.locator(".poster-north [data-north]")).toHaveAttribute("data-north", "0");
});
