import { auditTouchSizes, expect, test } from "./fixtures";

test.describe("what's new", () => {
  test("a returning user sees the release notes once, in their language", async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("last_seen_version", "2.3.0");
        localStorage.setItem("teetangart.lang", "km");
        sessionStorage.setItem("seeded", "1");
      }
    });
    await page.goto("/create");
    const modal = page.locator(".updates-modal");
    // The pop-up waits for the editor and then fetches the notes.
    await expect(modal).toBeVisible({ timeout: 15_000 });
    await expect(modal).toContainText("អ្វីថ្មី");
    await expect(modal.locator(".updates-try-link").first()).toHaveAttribute("href", "/town");

    await modal.getByRole("button", { name: "យល់ហើយ" }).click();
    await expect(modal).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".mobile-nav-tab")).toHaveCount(5);
    await expect(page.locator(".updates-modal")).toHaveCount(0);
  });

  test("the home page shows this version above the one before it", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".home-search input")).toBeVisible();
    const releases = page.locator("#whats-new .home-whats-new__release");
    await expect(releases).toHaveCount(2);
    for (const [k, version, link, points] of [
      [0, "2.13.0", "/town", 3],
      [1, "2.12.0", "/town", 6],
    ] as const) {
      const release = releases.nth(k);
      await expect(release).toHaveAttribute("data-version", version);
      await expect(release.locator(".home-whats-new__list li")).toHaveCount(points);
      await expect(release.locator(".home-whats-new__cta")).toHaveAttribute("href", link);
    }
  });

  test("every tool is one tap away on the home page @layout", async ({ page }) => {
    await page.goto("/");
    const tools = page.locator("#tools a");
    await expect(tools).toHaveCount(10);
    const links = await tools.evaluateAll((all) => all.map((a) => a.getAttribute("href")));
    expect(links.sort()).toEqual([
      "/area",
      "/city",
      "/create",
      "/design",
      "/plate",
      "/plate/studio",
      "/relief",
      "/relief/studio",
      "/shop",
      "/town",
    ]);
    for (const picture of await page.locator("#tools img").all()) {
      await picture.scrollIntoViewIfNeeded();
      await expect
        .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
    }
    expect((await auditTouchSizes(page)).overflowsSideways).toBe(false);
    await page.locator('#tools a[href="/area"]').click();
    await expect(page).toHaveURL(/\/area/);
  });
});
