import type { Page } from "@playwright/test";
import {
  fitChange,
  inward,
  NO_WORK,
  outward,
  readTown,
  standing,
  townQuery,
  type Thing,
  type Work,
} from "../../src/features/town/plan";
import { keyOf, pack, unpack } from "../../src/features/town/parcel";
import { PROJECTS, workOf } from "../../src/features/town/projects";
import { survey } from "../../src/features/town/survey";
import { auditTouchSizes, expect, test } from "./fixtures";
import { serveBuilding } from "./vectorTiles";

const [LAT, LON] = [12.2, 104.6];
const TOWN = `/town?c=${LAT},${LON}&r=500&n=Lotus+Town`;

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
  // One building of 30 m in the middle of the town.
  await serveBuilding(page, LAT, LON, 30);
});

async function openTown(page: Page) {
  await page.goto(TOWN);
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.locator('.town-editor[data-state="open"]')).toBeVisible({ timeout: 30_000 });
}
const count = (page: Page) => page.locator(".town-info [data-count]");
const tool = (page: Page, name: string) =>
  page.locator(".town-tools").getByRole("button", { name, exact: true }).click();

/** Taps the town, as a share of the screen. */
async function tap(page: Page, across: number, down: number) {
  const box = (await page.locator(".town-view canvas").boundingBox())!;
  await page.mouse.click(box.x + box.width * across, box.y + box.height * down);
}

/** Chooses the building in the middle, once the town stands still. */
async function choose(page: Page) {
  await tool(page, "Select");
  await expect(async () => {
    await tap(page, 0.5, 0.45);
    await expect(page.locator(".town-bubble")).toBeVisible({ timeout: 500 });
  }).toPass();
}

test("an address holds the place, the size and the name", () => {
  const town = readTown("?c=11.5564,104.9282&r=500&n=Lotus+Town");
  expect(town).toEqual({ lat: 11.5564, lon: 104.9282, radius: 500, name: "Lotus Town" });
  expect(readTown(townQuery(town!))).toEqual(town);
  for (const wrong of ["", "?c=abc", "?c=95,10&r=500", "?c=11.5"])
    expect(readTown(wrong)).toBeNull();
});

test("whatever is at the edge stands on the ground whole", async () => {
  const real = globalThis.fetch;
  // A map with nothing on it but the landmarks.
  globalThis.fetch = (address) =>
    Promise.resolve(
      String(address).endsWith("/planet")
        ? Response.json({ tiles: ["https://map.test/{z}/{x}/{y}"] })
        : new Response(null, { status: 404 }),
    );
  try {
    const { signal } = new AbortController();
    const { radius, things } = await survey({ lat: 11.5552, lon: 104.933 }, 500, "en", signal);
    expect(things.map(({ name }) => name)).toEqual(
      expect.arrayContaining(["The Bridge", "NagaWorld", "NagaWorld 2"]),
    );
    for (const thing of things)
      for (const x of [-0.5, 0.5])
        for (const z of [-0.5, 0.5])
          expect(Math.hypot(...outward(thing, [thing.wide * x, thing.deep * z]))).toBeLessThan(radius); // prettier-ignore
  } finally {
    globalThis.fetch = real;
  }
});

test("changes stay in bounds, and lie over what the map says", () => {
  const thing: Thing = { id: "w1", kind: "block", x: 10, z: -5, turn: 30, wide: 20, deep: 8, high: 6 }; // prettier-ignore
  const [x, z] = inward(thing, outward(thing, [7, -3]));
  expect(x).toBeCloseTo(7);
  expect(z).toBeCloseTo(-3);
  expect(fitChange({ high: 9000 }).high).toBeLessThanOrEqual(600);
  const added = { ...thing, id: "a1" };
  const work = { changes: { w1: { high: 12 } }, added: [added] };
  expect(standing([thing], work).map(({ id, high }) => [id, high])).toEqual([
    ["w1", 12],
    ["a1", 6],
  ]);
  expect(standing([thing], { ...NO_WORK, changes: { w1: { gone: true } } })).toEqual([]);
});

test("a plan fits in a link, and only what can be built is taken from one", async () => {
  const work: Work = { ...workOf(PROJECTS[0]!), changes: { w1: { high: 12, gone: true } } };
  const text = await pack(work);
  expect(text).toMatch(/^[\w-]+$/);
  expect(text.length).toBeLessThan(1000);
  const back = (await unpack(text))!;
  expect(back.changes).toEqual(work.changes);
  expect(back.added.map(({ id, style }) => [id, style])).toEqual(
    work.added.map(({ id, style }) => [id, style]),
  );
  expect(keyOf(text)).toBe(keyOf(text));
  const odd = { id: "a", kind: "tower", x: 0, z: 0, turn: 0, wide: 9, deep: 9, high: 9e4, wall: "url(x)" }; // prettier-ignore
  const taken = (await unpack(
    await pack({ changes: {}, added: [odd, { ...odd, kind: "ship" }] as unknown as Thing[] }),
  ))!;
  expect(taken.added).toHaveLength(1);
  expect(taken.added[0]!.high).toBeLessThanOrEqual(600);
  expect(taken.added[0]!.wall).toBeUndefined();
  expect(await unpack("nothing")).toBeNull();
});

test("the lengths of the planned bridges are the published ones", () => {
  const [first, second, ...roads] = workOf(PROJECTS[0]!).added;
  expect(first!.wide / 1190).toBeCloseTo(1, 1);
  expect(second!.wide / 1180).toBeCloseTo(1, 1);
  expect(first!.deep).toBe(27.5);
  expect(roads.every(({ style, deep }) => style === "road" && deep === 22.5)).toBe(true);
});

test("a planned project is opened, seen now and in the future, and shown @layout", async ({
  page,
}) => {
  test.slow();
  await serveBuilding(page, PROJECTS[0]!.lat, PROJECTS[0]!.lon, 30);
  await page.goto("/town");
  await page.getByRole("button", { name: /Friendship Bridge/ }).click();
  await expect(page).toHaveURL(/p=korea-bridge/);
  await page.getByRole("button", { name: "Skip" }).click();
  const editor = page.locator(".town-editor");
  await expect(editor).toHaveAttribute("data-state", "open", { timeout: 30_000 });
  const about = page.getByRole("button", { name: "About this project" });
  if (await about.isVisible()) await about.click();
  await expect(page.locator(".town-about")).toContainText("not published");
  await page.locator(".town-about").getByRole("button", { name: "Close" }).click();
  const audit = await auditTouchSizes(page);
  expect(audit.smallTargets.filter((name) => !name.startsWith("a."))).toEqual([]);
  expect({ ...audit, smallTargets: [] }).toEqual({
    smallTargets: [],
    smallInputs: [],
    tinyText: [],
    overflowsSideways: false,
  });
  const whole = await count(page).getAttribute("data-count");
  await page.getByRole("button", { name: "Now", exact: true }).click();
  await expect(page.getByRole("button", { name: "Now", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(count(page)).toHaveAttribute("data-count", whole!);
  await page.getByRole("button", { name: "Time of day: Day" }).click();
  await expect(editor).toHaveAttribute("data-light", "dusk");
  await page.getByRole("button", { name: "Show the plan" }).click();
  const show = page.locator(".town-show");
  await expect(show).toContainText("As it is now");
  await expect(show).toContainText("rough route", { timeout: 15_000 });
  await show.getByRole("button", { name: "Stop" }).click();
  await expect(show).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Future", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a drawn road and bridge go along in the shared link", async ({ page, browser }) => {
  test.slow();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: (text: string) => ((window as { copied?: string }).copied = text) },
    });
  });
  await openTown(page);
  await expect(page.getByRole("button", { name: "Future", exact: true })).toHaveCount(0);
  await tool(page, "Bridge");
  await page.getByRole("button", { name: "Arch", exact: true }).click();
  await tap(page, 0.3, 0.52);
  await tap(page, 0.6, 0.52);
  await expect(page.getByRole("button", { name: "Future", exact: true })).toBeVisible();
  await tool(page, "Road");
  const tip = page.locator(".town-tip");
  await expect(tip).toHaveText("Tap where the road begins");
  await tap(page, 0.35, 0.54);
  await expect(tip).toHaveText("Now tap the other end");
  await tap(page, 0.6, 0.54);
  await page.getByRole("button", { name: "Share link" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as { copied?: string }).copied))
    .toContain("#w=");
  const link = await page.evaluate(() => (window as { copied?: string }).copied!);
  const sent = (await unpack(link.split("#w=")[1]!))!;
  expect(sent.added.map(({ style }) => style)).toEqual(["arch", "road"]);

  // Opened by someone else, it is kept among their towns.
  const other = await (await browser.newContext()).newPage();
  await other.goto(new URL(link.replace("https://teetang.art", ""), page.url()).href);
  await expect(other).toHaveURL(/k=/);
  await expect(other).not.toHaveURL(/#w=/);
  const kept = await other.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(kept).toContain("arch");
  await other.context().close();
});

test("a town is picked, drawn, built and kept @layout", async ({ page }) => {
  test.slow();
  await page.goto("/town");
  await expect(page.locator('.town-map[data-ready="true"]')).toBeVisible();
  await page.getByRole("button", { name: "Kampot" }).click();
  await page.getByLabel("How big?").fill("500");
  await expect(page.locator(".town-size-field b")).toHaveText("500 m");
  expect(await auditTouchSizes(page)).toEqual({
    smallTargets: [],
    smallInputs: [],
    tinyText: [],
    overflowsSideways: false,
  });
  await page.getByRole("button", { name: "Build it in 3D" }).click();
  await expect(page).toHaveURL(/\/town\?c=.*r=500/);
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(count(page)).toContainText("500 m radius", { timeout: 30_000 });
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.locator(".town-info")).toContainText("Approved");
  await page.getByRole("button", { name: "Back to my towns" }).click();
  const mine = page.locator(".town-list:not(.town-projects) li");
  await expect(mine).toHaveCount(1);
  await expect(mine).toContainText("Kampot");
  page.once("dialog", (dialog) => void dialog.accept());
  await mine.getByRole("button", { name: /^Delete/ }).click();
  await expect(mine).toHaveCount(0);
});

test("a building is resized, coloured and removed, and each step undone @layout", async ({
  page,
}) => {
  test.slow();
  await openTown(page);
  await expect(count(page)).toHaveAttribute("data-count", "1");
  await choose(page);
  const high = page.locator(".town-sizes > div").first();
  await expect(high).toContainText("Height 30 m");
  const audit = await auditTouchSizes(page);
  // The credits are links inside a line of text.
  expect(audit.smallTargets.filter((name) => !name.startsWith("a."))).toEqual([]);
  expect({ ...audit, smallTargets: [] }).toEqual({
    smallTargets: [],
    smallInputs: [],
    tinyText: [],
    overflowsSideways: false,
  });
  await page.getByRole("button", { name: "More: Height" }).click();
  await expect(high).toContainText("Height 33 m");
  // The blue dot on the roof, pulled up.
  const grip = (await page.locator('.town-grip[data-side="high"]').boundingBox())!;
  await page.mouse.move(grip.x + 22, grip.y + 22);
  await page.mouse.down();
  await page.mouse.move(grip.x + 22, grip.y - 30, { steps: 4 });
  await page.mouse.up();
  await expect(high).not.toContainText("Height 33 m");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(high).toContainText("Height 33 m");

  await page.getByRole("button", { name: "Colour", exact: true }).click();
  const orange = page.getByRole("button", { name: "Colour 9" });
  await orange.click();
  await expect(orange).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Remove" }).click();
  await expect(count(page)).toHaveAttribute("data-count", "0");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(count(page)).toHaveAttribute("data-count", "1");

  // Still so the next time it is opened.
  await page.getByRole("button", { name: "Back to my towns" }).click();
  await page
    .getByRole("button", { name: /Lotus Town/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.locator('.town-editor[data-state="open"]')).toBeVisible({ timeout: 30_000 });
  await choose(page);
  await expect(high).toContainText("Height 33 m");
});

test("new things are placed, measured, erased and saved as a picture", async ({ page }) => {
  test.slow();
  await openTown(page);
  await tool(page, "House");
  await tap(page, 0.3, 0.48);
  await expect(count(page)).toHaveAttribute("data-count", "2");
  await tool(page, "Building");
  await tap(page, 0.7, 0.48);
  await expect(count(page)).toHaveAttribute("data-count", "3");
  await tool(page, "Bridge");
  await tap(page, 0.3, 0.52);
  await expect(page.locator(".town-tip")).toHaveText("Now tap the other end");
  await tap(page, 0.6, 0.52);
  await expect(page.locator(".town-tip")).toHaveText("Tap where the bridge begins");
  await tool(page, "Measure");
  await tap(page, 0.3, 0.5);
  await tap(page, 0.7, 0.5);
  await expect(page.locator(".town-distance")).toHaveText(/^\d{3} m$/);
  await tool(page, "Erase");
  await tap(page, 0.5, 0.45);
  await expect(count(page)).toHaveAttribute("data-count", "2");
  await page.getByRole("button", { name: "2D" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save as a picture" }).click();
  expect((await download).suggestedFilename()).toBe("town.png");
});

test("a town that cannot be loaded says so, and can be tried again", async ({ page }) => {
  test.slow();
  await page.route("https://tiles.openfreemap.org/planet", (route) => route.abort());
  await page.goto(TOWN);
  await expect(page.getByRole("alert")).toContainText("could not be loaded");
  await page.unroute("https://tiles.openfreemap.org/planet");
  await serveBuilding(page, LAT, LON, 30);
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(count(page)).toHaveAttribute("data-count", "1", { timeout: 30_000 });
});
