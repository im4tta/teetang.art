import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { MeshBasicMaterial, Vector3 } from "three";
import { buildHouses } from "../../src/features/shop/houses";
import { Kit } from "../../src/features/shop/kit";
import { makeLife, type Mover } from "../../src/features/shop/life";
import { LANDMARKS } from "../../src/features/shop/landmarks";
import { compassHeading } from "../../src/features/shop/phone";
import { plusCodeSpot, readPlusCode } from "../../src/features/shop/plusCode";
import { along, readStreets } from "../../src/features/shop/streets";
import { lightAt, placeSignals } from "../../src/features/shop/signals";
import { shadeAt, skyAt } from "../../src/features/shop/sun";
import { plantTrees } from "../../src/features/shop/trees";
import { auditTouchSizes, expect, test } from "./fixtures";
import { buildingTile, roadTile, text, vectorLayer } from "./vectorTiles";

/** A bare map style and a road with one bend, in place of the real services. */
test.beforeEach(async ({ page }) => {
  await page.route("https://tiles.openfreemap.org/styles/liberty", (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: {
          openmaptiles: {
            type: "geojson",
            data: {
              type: "Feature",
              properties: { name: "Lotus Bakery", class: "shop", subclass: "bakery" },
              geometry: { type: "Point", coordinates: [104.9202, 11.5512] },
            },
          },
        },
        layers: [
          { id: "back", type: "background", paint: { "background-color": "#e8e4dc" } },
          { id: "poi", type: "circle", source: "openmaptiles", paint: { "circle-opacity": 0 } },
        ],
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

test.beforeEach(({ page }) =>
  page.route(/^https:\/\/(maps|www)\.google\.com\//, (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>Google</p>" }),
  ),
);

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

  test("takes a Plus Code, whole or as Google Maps copies it", async ({ page }) => {
    // Google's own examples.
    const spot = (text: string, lat = 0, lon = 0) => {
      const found = plusCodeSpot(readPlusCode(text)!, { lat, lon });
      return [found.lat.toFixed(5), found.lon.toFixed(5)];
    };
    expect(spot("8FVC2222+22")).toEqual(["47.00006", "8.00006"]);
    expect(spot("9C3W9QCJ+2VX")).toEqual(["51.37011", "-1.21777"]);
    expect(spot("9QCJ+2VX", 51.3708675, -1.217765625)).toEqual(["51.37011", "-1.21777"]);
    expect(spot("https://plus.codes/8FVC2222+22")).toEqual(["47.00006", "8.00006"]);
    // Just over the edge of the square its neighbour is in.
    expect(spot("2222+22", 46.99, 7.99)).toEqual(["47.00006", "8.00006"]);
    for (const text of ["Phnom Penh", "HW3+XX", "HW3C+", "11.55, 104.92", "XXXXHW3C+XX"])
      expect(readPlusCode(text)).toBeNull();

    await page.route(/nominatim.*search/, (route) =>
      route.fulfill({
        json: [{ lat: "13.3617", lon: "103.8590", display_name: "Siem Reap, Cambodia" }],
      }),
    );
    await page.goto("/shop");
    const search = page.getByRole("searchbox");
    // Alone it could be in any town.
    await search.fill("9V65+QJ");
    await expect(page.getByText("Write the town after the code")).toBeVisible();
    await search.fill("9V65+QJ Siem");
    await expect(page.getByText("Looking for that town")).toBeVisible();
    await search.fill("9V65+QJ Siem Reap, Cambodia");
    await page.getByRole("button", { name: /9V65\+QJ .* Siem Reap/ }).click();
    await expect(page).toHaveURL(/s=13\.36\d+%2C103\.85\d+/);
    await expect(page.getByRole("button", { name: "Save card" })).toBeEnabled();
  });

  test("measured heights are there for the middle of Phnom Penh", async () => {
    const file = await readFile("public/heights/12967-7662.bin");
    const heights = gunzipSync(file);
    expect(heights).toHaveLength(256 * 256);
    expect(Math.max(...heights)).toBeGreaterThan(60);
  });

  test("trees grow in a park, but not on its houses", () => {
    const layer = (name: string, square: [number, number, number, number], kind?: string) =>
      vectorLayer(name, square, "class", text(1, kind ?? "house"));
    const tile = Buffer.from([
      ...layer("landcover", [0, 0, 1024, 1024], "grass"),
      ...layer("building", [0, 0, 512, 1024]),
    ]);
    const data = tile.buffer.slice(tile.byteOffset, tile.byteOffset + tile.length) as ArrayBuffer;
    const place = (x: number, y: number): [number, number] => [x * 2400, y * 2400];
    const trees = plantTrees(data, place, () => false);
    expect(trees.length).toBeGreaterThan(100);
    for (const { x, z } of trees) {
      expect(x).toBeGreaterThan(300);
      expect(x).toBeLessThan(600);
      expect(z).toBeLessThan(600);
    }
    expect(plantTrees(data, place, () => true)).toHaveLength(0);
  });

  test("landmarks are as tall as the real ones, and houses stand on their outlines", async () => {
    const height = (name: string) => {
      const kit = new Kit();
      LANDMARKS.find((landmark) => landmark.name === name)!.build(kit);
      const model = kit.finish();
      model.computeBoundingBox();
      expect(model.boundingBox!.min.y).toBeGreaterThan(-1);
      return Math.round(model.boundingBox!.max.y);
    };
    // The release note tells how many there are.
    expect(LANDMARKS).toHaveLength(28);
    expect(height("Independence Monument")).toBe(37);
    expect(height("Vattanac Capital")).toBe(187);
    expect(height("Throne Hall")).toBe(59);
    expect(height("Norodom Sihanouk Memorial")).toBe(27);
    expect(height("Win-Win Memorial")).toBe(54);
    // The statues in the provinces are the smallest.
    for (const { name } of LANDMARKS) expect(height(name)).toBeGreaterThan(8);

    const tile = buildingTile([1024, 1024, 1104, 1064], 40);
    const data = tile.buffer.slice(tile.byteOffset, tile.byteOffset + tile.length) as ArrayBuffer;
    const place = (x: number, y: number): [number, number] => [x * 2400, y * 2400];
    const houses = await buildHouses(data, place, () => false);
    houses.computeBoundingBox();
    const { min, max } = houses.boundingBox!;
    expect([min.x, max.x, min.z, max.z].map(Math.round)).toEqual([600, 647, 600, 623]);
    expect(max.y).toBeGreaterThanOrEqual(40);
    // A landmark takes the place of the houses on the map.
    // One whose height the map does not know is as high as it was measured: five floors.
    const unknown = buildingTile([1024, 1024, 1104, 1064], 5);
    const measured = await buildHouses(
      unknown.buffer.slice(unknown.byteOffset, unknown.byteOffset + unknown.length) as ArrayBuffer,
      place,
      () => false,
      () => 17,
    );
    measured.computeBoundingBox();
    expect(measured.boundingBox!.max.y).toBeGreaterThanOrEqual(17);
    expect(measured.boundingBox!.max.y).toBeLessThan(26);

    const none = await buildHouses(data, place, () => true);
    expect(none.getAttribute("position").count).toBe(0);
  });

  test("the tour's sky, speed, camera and rider can be set, and signs stand by the road @layout", async ({
    page,
  }) => {
    // Without a graphics card this alone fills the usual half minute.
    test.slow();
    await page.goto(LINK);
    await page.getByRole("button", { name: "Preview the way" }).click();
    await page.getByRole("button", { name: "Pause" }).click();
    await page.getByRole("button", { name: "Speed 1×" }).click();
    await expect(page.getByRole("button", { name: "Speed 2×" })).toBeVisible();

    await page.getByRole("button", { name: "Settings" }).click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("slider", { name: "Time of day" }).fill("21");
    await expect(settings).toContainText("21:00");
    await settings.getByRole("slider", { name: "Look round" }).fill("30");
    await settings.getByRole("button", { name: "Car" }).click();
    await expect(page).toHaveURL(/c=car/);
    const audit = await auditTouchSizes(page);
    expect(audit.overflowsSideways).toBe(false);
    await settings.getByRole("button", { name: "Live" }).click();
    await page.getByRole("button", { name: "Settings" }).click();

    // It stands 130 m on, and lies behind once the way is travelled.
    const sign = page.locator(".shop-sign button");
    await expect(sign).toHaveText("Lotus Bakery");
    await sign.click();
    const place = page.getByRole("dialog", { name: "Lotus Bakery" });
    await expect(place.getByRole("link", { name: "Google Maps" })).toBeVisible();
    await place.getByRole("button", { name: "Close" }).click();
    await page.getByRole("slider", { name: "Along the way" }).fill("1500");
    await expect(sign).toHaveCount(0);
    await expect(page.locator(".shop-guide")).toContainText("Street 154");
  });

  test("the way is saved as a video, or called off @layout", async ({ page }) => {
    // Every picture is drawn in full, and CI has no graphics card.
    test.slow();
    await page.goto(LINK);
    await page.getByRole("button", { name: "Save video" }).click();
    const panel = page.getByRole("dialog", { name: "Save video" });
    await panel.getByRole("button", { name: "Tall 9:16" }).click();
    await expect(panel.getByRole("button", { name: "Full HD" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const audit = await auditTouchSizes(page);
    expect(audit.overflowsSideways).toBe(false);
    for (const button of await panel.getByRole("button").all())
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    const size = () =>
      page.locator(".shop-map").evaluate((box) => [box.clientWidth, box.clientHeight]);
    const before = await size();
    await panel.getByRole("button", { name: "Make video" }).click();
    const picture = page.locator(".shop-film canvas");
    await expect(picture).toHaveJSProperty("width", 1080);
    await expect(picture).toHaveJSProperty("height", 1920);
    await expect(page.locator(".shop-panel")).toHaveAttribute("inert");
    await expect(page.locator(".shop-film progress")).not.toHaveJSProperty("value", 0, {
      timeout: 60_000,
    });
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(panel.getByRole("button", { name: "Make video" })).toBeVisible();
    // The map has its own size again, and nobody is told that something failed.
    expect(await size()).toEqual(before);
    await expect(page.locator(".app-toast--error")).toHaveCount(0);
  });

  test("a finished video has the length and size that were asked for", async ({ page }) => {
    test.setTimeout(180_000);
    const points = [
      [104.9298, 11.56],
      [104.93, 11.56],
    ];
    await page.route("https://router.project-osrm.org/**", (route) =>
      route.fulfill({
        json: { code: "Ok", routes: [{ legs: [], geometry: { coordinates: points } }] },
      }),
    );
    await page.goto(LINK);
    await page.getByRole("button", { name: "Save video" }).click();
    // The shortest film there is: a short way at four times the speed.
    await page.getByRole("button", { name: "Speed 1×" }).click();
    await page.getByRole("button", { name: "Speed 2×" }).click();
    const panel = page.getByRole("dialog", { name: "Save video" });
    await panel.getByRole("button", { name: "Square 1:1" }).click();
    await panel.getByRole("checkbox", { name: /turns/ }).uncheck();
    const saved = page.waitForEvent("download", { timeout: 160_000 });
    await panel.getByRole("button", { name: "Make video" }).click();
    expect((await saved).suggestedFilename()).toMatch(/^shop-directions\.(mp4|webm)$/);
    const video = page.locator(".shop-film video");
    await expect(video).toHaveJSProperty("videoWidth", 1080);
    await expect(video).toHaveJSProperty("videoHeight", 1080);
    // Fifteen seconds at four times the speed, with a stand of 1 s before and 2.5 s after.
    expect(await video.evaluate((film: HTMLVideoElement) => film.duration)).toBeCloseTo(7.25, 1);
  });

  test("Street View walks the way, without our map beside it", async ({ page }) => {
    await page.goto(LINK);
    await page.getByRole("button", { name: "Preview the way" }).click();
    await page.getByRole("button", { name: "Street View", exact: true }).click();
    const view = page.locator(".shop-street__view iframe:not([data-waiting])");
    const spot = async () =>
      new URL((await view.getAttribute("src"))!).searchParams.get("cbll")!.split(",").map(Number);
    await expect(view).toHaveAttribute("src", /output=svembed/);
    await expect(page.locator(".shop-map")).toBeHidden();
    await expect(page.locator(".shop-mini")).toHaveCount(0);
    await expect(page.locator(".shop-street__map iframe").first()).toHaveAttribute(
      "src",
      /output=embed/,
    );
    const [lat] = await spot();
    await page.getByRole("button", { name: "Step forward" }).click();
    // The first road goes north: 25 m further on, and still looking that way.
    await expect.poll(async () => (await spot())[0]! - lat!).toBeCloseTo(25 / 111_195, 5);
    await expect(view).toHaveAttribute("src", /cbp=11,0,/);
    await page.getByRole("button", { name: "Look right" }).click();
    await expect(view).toHaveAttribute("src", /cbp=11,45,/);
    await page.getByRole("button", { name: "Drive" }).click();
    await expect(page.locator(".shop-map")).toBeVisible();
  });

  test("the way is led elsewhere by dragging it, and drawn by hand", async ({ page }) => {
    await page.goto(LINK);
    await expect(page.locator(".shop-map[data-ready=true]")).toBeVisible({ timeout: 25_000 });
    await expect(page.locator(".shop-status")).toContainText("2.2 km");
    await page.waitForTimeout(900);
    const [from, shop] = await Promise.all(
      [0, 1].map(async (i) => (await page.locator(".shop-pin__dot").nth(i).boundingBox())!),
    );
    // Halfway along the second road, which runs level to the shop.
    const x = (from!.x + shop!.x) / 2 + 8;
    const y = shop!.y + 8;
    const asked = page.waitForRequest(/driving\/[^;?]+;[^;?]+;[^;?]+\?/);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 20, { steps: 4 });
    await page.mouse.move(x, y + 60, { steps: 4 });
    await page.mouse.up();
    await asked;
    await expect(page).toHaveURL(/v=11\.55\d+%2C104\.92\d+/);
    const point = page.getByRole("button", { name: "Remove route point 1" });
    await expect(point).toBeVisible();

    await page.getByRole("button", { name: "Route", exact: true }).click();
    await page.getByRole("checkbox", { name: /Follow the roads/ }).uncheck();
    await expect(page).toHaveURL(/r=free/);
    await expect(page.locator(".shop-status")).toContainText("along your own route");
    await point.click();
    await expect(page).not.toHaveURL(/v=/);
  });

  test("the sun stands where it does over Phnom Penh", () => {
    const at = (utc: string) => skyAt(Date.parse(utc), 11.55, 104.92);
    // Noon comes a little before twelve, and in December the sun is low in the south.
    const noon = at("2026-12-25T05:00:00Z").sun;
    expect(noon.altitude).toBeGreaterThan(54);
    expect(noon.altitude).toBeLessThan(56);
    expect(Math.abs(noon.azimuth - 180)).toBeLessThan(6);
    // It set at about 17:42 there, in the west-south-west.
    const evening = at("2026-12-25T10:42:00Z").sun;
    expect(Math.abs(evening.altitude)).toBeLessThan(2);
    expect(Math.abs(evening.azimuth - 246)).toBeLessThan(3);
    // The moon was full on the 24th.
    expect(Math.abs(at("2026-12-24T01:28:00Z").phase - 0.5)).toBeLessThan(0.02);
    expect(shadeAt(-20).night).toBe(true);
    expect(shadeAt(60).dark).toBe(0);
  });
});

test("the compass is read however the phone is held", () => {
  const read = (alpha: number, beta: number, gamma: number, screen = 0) =>
    Math.round(compassHeading({ alpha, beta, gamma, absolute: true }, screen)!) % 360;
  // Flat on the hand, tipped up, and upright: turned right by 90 degrees each time.
  for (const beta of [0, 45, 80]) expect(read(270, beta, 0)).toBe(90);
  expect(read(0, 0, 0, 90)).toBe(90);
  const none = { alpha: 10, beta: 0, gamma: 0, absolute: false };
  // A compass that does not know north says nothing; an iPhone gives the answer ready made.
  expect(compassHeading(none)).toBeNull();
  expect(compassHeading({ ...none, webkitCompassHeading: 200 })).toBe(200);
  expect(
    compassHeading({ ...none, webkitCompassHeading: 200, webkitCompassAccuracy: -1 }),
  ).toBeNull();
});

test("the phone's own place and compass lead the way", async ({ page, context }) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("router.project-osrm")) asked.push(request.url());
  });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 11.55, longitude: 104.92, accuracy: 8 });
  await page.clock.install();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/shop?s=11.56,104.93");
  await page.getByRole("button", { name: "Guide me" }).click();
  await expect(page.locator(".shop-tour--on")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".shop-guide")).toContainText("GPS ±8 m");
  await expect(page.locator(".shop-guide")).toContainText("1110 m");
  // The phone sets the pace, so there is nothing to play.
  await expect(page.locator(".shop-tour__line")).toHaveCount(0);

  await context.setGeolocation({ latitude: 11.555, longitude: 104.92, accuracy: 8 });
  await expect(page.locator(".shop-guide")).toContainText(/5[56]0 m/);
  await page.evaluate(() =>
    window.dispatchEvent(
      new DeviceOrientationEvent("deviceorientationabsolute", {
        alpha: 270,
        beta: 40,
        gamma: 0,
        absolute: true,
      }),
    ),
  );
  await expect(page.locator(".shop-compass")).toHaveText("E");
  expect(asked).toHaveLength(1);

  // Off the way for a while, a new one is asked for from there, and the tour goes on.
  await context.setGeolocation({ latitude: 11.555, longitude: 104.94, accuracy: 9 });
  // Its accuracy tells that the new place has come.
  await expect(page.locator(".shop-guide")).toContainText("GPS ±9 m");
  // The shop is the nearest point of the way, but a kilometre from here.
  await expect(page.locator(".shop-guide")).toContainText("Off the way");
  await page.clock.fastForward(31_000);
  // A phone tells its place again and again.
  let latitude = 11.555;
  await expect
    .poll(async () => {
      latitude += 0.00001;
      await context.setGeolocation({ latitude, longitude: 104.94, accuracy: 10 });
      return asked.length;
    })
    .toBe(2);
  expect(asked[1]).toContain("104.94");
  await expect(page.locator(".shop-tour--on")).toBeVisible();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("button", { name: "Guide me" })).toBeVisible();
  // What was shared stays as it was: nobody's own place is written into the link.
  expect(page.url()).not.toContain("104.94");
});

test("without leave to know the place, one is told so", async ({ page, context }) => {
  await context.clearPermissions();
  await page.goto("/shop?s=11.56,104.93");
  await page.getByRole("button", { name: "Guide me" }).click();
  await expect(page.locator(".app-toast--error")).toBeVisible();
  await expect(page.getByRole("button", { name: "Guide me" })).toBeEnabled();
});

test("the tour stays clear of the phone's clock", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/shop?s=11.56,104.93&f=11.55,104.92");
  await page.locator(".shop-tour__start").click();
  // As on a phone whose page lies under the clock.
  await page.locator(".shop-stage").evaluate((stage) => stage.style.setProperty("--clock", "54px"));
  for (const part of [".shop-guide", ".shop-mini"])
    expect((await page.locator(part).boundingBox())!.y).toBeGreaterThanOrEqual(64);
  const boxes = await Promise.all(
    [".shop-mini", ".shop-compass", ".maplibregl-ctrl-attrib"].map((part) =>
      page.locator(`.shop-stage ${part}`).last().boundingBox(),
    ),
  );
  expect(boxes[1]!.y).toBeGreaterThan(boxes[0]!.y + boxes[0]!.height);
  expect(boxes[2]!.y).toBeGreaterThanOrEqual(boxes[1]!.y + boxes[1]!.height);
  expect(boxes[1]!.height).toBeGreaterThanOrEqual(44);
});

test("street furniture stands beside the asphalt, not on it", () => {
  const tile = roadTile([0, 2048], [4096, 2048], "primary");
  const streets = readStreets(tile, (x, y) => [x * 2400, y * 2400]);
  expect(streets.ways).toHaveLength(1);
  expect(along(streets.ways[0]!, 600)).toMatchObject({ x: 600, z: 1200, turn: 0 });
  const lamps = streets.lamps();
  expect(lamps.length).toBeGreaterThan(50);
  // A primary street is 13 metres wide.
  for (const { z } of [...lamps, ...streets.avenue()])
    expect(Math.abs(z - 1200)).toBeGreaterThan(6.5);
  expect(streets.facesStreet(600, 1210, 0, -1)).toBe(true);
  expect(streets.facesStreet(600, 1210, 0, 1)).toBe(false);
});

test("signals stand only where they are mapped, and never green for both streets", async () => {
  const streets = readStreets(roadTile([0, 2048], [4096, 2048], "primary"), (x, y) => [
    x * 2400,
    y * 2400,
  ]);
  expect(placeSignals(streets, [])).toEqual([]);
  // A mapped point far from any street belongs to none of these.
  expect(placeSignals(streets, [[600, 1300]])).toEqual([]);
  const posts = placeSignals(streets, [[600, 1200]]);
  expect(posts).toHaveLength(2);
  for (const { x, z } of posts) {
    expect(Math.abs(x - 600)).toBeLessThan(25);
    expect(Math.abs(z - 1200)).toBeGreaterThan(6.5);
  }
  // One for each direction, on the right of those who come.
  expect(posts.map(({ z }) => Math.sign(z - 1200)).sort()).toEqual([-1, 1]);

  for (let second = 0; second < 90; second += 0.5) {
    const lights = [lightAt(0, second), lightAt(1, second)];
    expect(lights.filter((light) => light === "red").length).toBeGreaterThan(0);
  }

  const { signals, crossings, source } = JSON.parse(
    await readFile("public/signals.json", "utf8"),
  ) as { signals: [number, number][]; crossings: [number, number][]; source: string };
  expect(source).toContain("OpenStreetMap");
  expect(signals.length).toBeGreaterThan(400);
  for (const [lon, lat] of [...signals, ...crossings]) {
    expect(lon).toBeGreaterThan(102.3);
    expect(lon).toBeLessThan(107.7);
    expect(lat).toBeGreaterThan(9.9);
    expect(lat).toBeLessThan(14.7);
  }
});

test("vehicles wait at red, one behind the other, and go on at green", () => {
  const streets = readStreets(roadTile([0, 2048], [4096, 2048], "primary"), (x, y) => [
    x * 2400,
    y * 2400,
  ]);
  placeSignals(streets, [[600, 1200]]);
  const [way] = streets.ways;
  const stop = way!.stops!.find(({ back }) => !back)!;
  const life = makeLife(new MeshBasicMaterial(), { value: new Vector3() });
  const car = (from: number): Mover => ({
    way: way!,
    kind: "car",
    from,
    speed: 7,
    aside: 2,
    back: false,
    colour: "#fff",
    i: 1,
  });
  const cars = [car(stop.at - 20), car(stop.at - 40)];
  const run = (from: number, to: number) => {
    for (let t = from; t < to; t += 0.05) cars.forEach((mover) => life.step(mover, t, 0.05));
  };
  let red = 0;
  while (lightAt(stop.axis, red) !== "red") red++;
  run(red, red + 12);
  expect(cars[0]!.from).toBeLessThan(stop.at);
  expect(cars[0]!.from).toBeGreaterThan(stop.at - 8);
  // Not one inside the other.
  expect(cars[0]!.from - cars[1]!.from).toBeGreaterThan(4.5);
  let green = red + 12;
  while (lightAt(stop.axis, green) !== "green") green++;
  run(green, green + 8);
  for (const mover of cars) expect(mover.from).toBeGreaterThan(stop.at);
  life.remove();
});
