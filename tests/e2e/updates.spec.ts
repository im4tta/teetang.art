import { expect, test } from "./fixtures";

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
    await expect(modal.locator(".updates-try-link").first()).toHaveAttribute(
      "href",
      "/relief?place=WLD&look=data&m=life",
    );

    await modal.getByRole("button", { name: "យល់ហើយ" }).click();
    await expect(modal).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".mobile-nav-tab")).toHaveCount(5);
    await expect(page.locator(".updates-modal")).toHaveCount(0);
  });

  test("the home page shows this version above the one before it", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".home-new-pill")).toHaveAttribute("href", "/relief");
    const releases = page.locator("#whats-new .home-whats-new__release");
    await expect(releases).toHaveCount(2);
    for (const [k, version, link] of [
      [0, "2.5.0", "/relief?place=WLD&look=data&m=life"],
      [1, "2.4.0", "/relief"],
    ] as const) {
      const release = releases.nth(k);
      await expect(release).toHaveAttribute("data-version", version);
      await expect(release.locator(".home-whats-new__list li")).toHaveCount(4);
      await expect(release.locator(".home-whats-new__cta")).toHaveAttribute("href", link);
    }
  });
});
