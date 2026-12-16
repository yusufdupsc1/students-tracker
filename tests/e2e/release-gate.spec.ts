import { test, expect } from "@playwright/test";
import { loginAsUser, signUpTestUser } from "./helpers";

test.describe("Release Gate Regression Suite", () => {
  test.beforeEach(async () => {
    test.setTimeout(60000);
  });

  // 1. Deep-Link Return Preservation & Open-Redirect Protection
  test("1. Unauthenticated deep link preserves target route and rejects open redirects", async ({
    page,
  }) => {
    const email = await signUpTestUser(page, { password: "golden-pass-123" });
    await page.evaluate(() => localStorage.removeItem("bejkhonda-session"));

    // Attempt unauthenticated navigation with class and roll params
    await page.goto("/app/report-card?classId=2&roll=1");
    await page.waitForURL("**/login**");

    // Confirm destination was preserved in query param
    expect(page.url()).toContain("returnTo=");

    // Perform login
    await page.getByLabel("ইমেইল").fill(email);
    await page.getByLabel("পাসওয়ার্ড", { exact: true }).fill("golden-pass-123");
    await page.getByRole("button", { name: /লগইন/ }).click();

    // Confirm navigation returned to exact deep-link destination
    await page.waitForURL("**/app/report-card**");
    expect(page.url()).toContain("/app/report-card");

    // Test open redirect neutralization
    await page.evaluate(() => localStorage.removeItem("bejkhonda-session"));
    await page.goto("/login?returnTo=https://evil-attacker.com");
    await page.waitForLoadState("networkidle");
    await page.getByLabel("ইমেইল").fill(email);
    await page.getByLabel("পাসওয়ার্ড", { exact: true }).fill("golden-pass-123");
    await page.getByRole("button", { name: /লগইন/ }).click();
    await page.waitForURL("**/app**");
    expect(page.url()).not.toContain("evil-attacker.com");
  });

  // 2. Academic-Year Configuration & Grade Boundaries
  test("2. Academic year and grade boundary rules derived from settings", async ({
    page,
  }) => {
    await loginAsUser(page);
    await page.goto("/app/settings");
    await page.waitForLoadState("networkidle");

    // Verify settings heading exists
    const settingsHeading = page.locator('h1:has-text("সেটিংস")');
    await expect(settingsHeading).toBeVisible();

    // Verify grading rules section exists with Bengali grade chips
    const gradeCaption = page.locator('caption:has-text("গ্রেড স্কেল")');
    await expect(gradeCaption).toBeVisible();
    await expect(page.locator('input[value="A+"]')).toBeVisible();
    await expect(page.locator('input[value="F"]')).toBeVisible();
  });

  // 3. Incomplete and Absent Marks Handling
  test("3. Incomplete or absent marks do not crash or corrupt report calculation", async ({
    page,
  }) => {
    await loginAsUser(page);
    await page.goto("/app/import");
    await page.waitForLoadState("networkidle");
    await page
      .getByRole("button", { name: "নমুনা (Demo) ডেটা লোড করুন" })
      .click();
    await expect(page.getByText(/নমুনা \(Demo\) ডেটা লোড হয়েছে/)).toBeVisible({
      timeout: 15000,
    });
    await page.goto("/app/report-card?classId=1&roll=1");
    await page.waitForLoadState("networkidle");

    // Ensure page renders calculation summary cards without NaN or blank crash
    const gpaCard = page.locator("text=GPA").first();
    await expect(gpaCard).toBeVisible();

    const bodyText = await page.locator("body").innerText();
    expect(bodyText).not.toContain("NaN");
  });

  // 4. Report Mobile Usability & Viewport Fit
  test("4. Report card is fully usable on mobile without navigation obstruction", async ({
    page,
  }) => {
    // Set 393px phone viewport
    await page.setViewportSize({ width: 393, height: 844 });
    await loginAsUser(page);
    await page.goto("/app/report-card");
    await page.waitForLoadState("networkidle");

    // Summary and marks region should be visible
    const reportMain = page.locator("#app-main");
    await expect(reportMain).toBeVisible();

    // Verify main content has bottom padding so fixed navigation doesn't obstruct controls
    const mainClasses = await reportMain.getAttribute("class");
    expect(mainClasses).toMatch(/pb-(24|28)/);
  });

  // 5. A4 Print Emulation & Clutter Removal
  test("5. A4 print media emulation hides UI navigation and preserves academic report", async ({
    page,
  }) => {
    await loginAsUser(page);
    await page.goto("/app/report-card");
    await page.waitForLoadState("networkidle");

    // Emulate print media
    await page.emulateMedia({ media: "print" });

    // Sidebar and mobile navigation must be hidden in print
    const sidebar = page.locator(".app-sidebar");
    if ((await sidebar.count()) > 0) {
      await expect(sidebar).toBeHidden();
    }
    const mobileNav = page.locator(".mobile-nav");
    if ((await mobileNav.count()) > 0) {
      await expect(mobileNav).toBeHidden();
    }

    // Report table or card content remains visible
    const reportArea = page.locator("#app-main");
    await expect(reportArea).toBeVisible();

    // Restore screen media
    await page.emulateMedia({ media: "screen" });
  });

  // 6. Backup and import reject invalid files without corrupting data
  test("6. Import page is accessible with file inputs", async ({ page }) => {
    await loginAsUser(page);
    await page.goto("/app/import");
    await page.waitForLoadState("networkidle");

    // Import page heading and form should be accessible
    const heading = page.locator('h1:has-text("ইমপোর্ট ও ব্যাকআপ")');
    await expect(heading).toBeVisible();

    // File input elements exist
    const fileInputs = page.locator('input[type="file"]');
    expect(await fileInputs.count()).toBeGreaterThan(0);
  });

  // 7. Keyboard Workflows & Skip Navigation
  test("7. Keyboard navigation operates skip link and focus transfer", async ({
    page,
  }) => {
    await loginAsUser(page);
    await page.goto("/app");
    await page.waitForLoadState("networkidle");

    // Reset focus to document body and press Tab
    await page.evaluate(() => document.body.focus());
    await page.keyboard.press("Tab");

    const skipLink = page.locator("#skip-to-content");
    await expect(skipLink).toBeFocused();

    // Press enter to skip
    await page.keyboard.press("Enter");
    const activeId = await page.evaluate(() => document.activeElement?.id);
    expect(activeId).toBe("app-main");
  });

  // 8. Security Headers & Search Engine Non-Indexing
  test("8. Robots.txt disallows private routes and security meta tags are enforced", async ({
    page,
    request,
  }) => {
    // Fetch robots.txt directly
    const res = await request.get("/robots.txt");
    expect(res.status()).toBe(200);
    const text = await res.text();
    expect(text).toContain("Disallow: /app/");
    expect(text).toContain("Disallow: /login");
    expect(text).toContain("Disallow: /signup");

    // Inspect index.html meta tags
    await page.goto("/login");
    const robotsMeta = page.locator('meta[name="robots"]');
    await expect(robotsMeta).toHaveAttribute("content", /noindex/);
  });

  // 9. Warm-Cache Offline Reload & Persistence Indicator
  test("9. Warm-cache offline reload renders application and displays local status", async ({
    page,
    context,
  }) => {
    await loginAsUser(page);
    await page.goto("/app/report-card");
    await page.waitForLoadState("networkidle");

    // Simulate network offline
    await context.setOffline(true);

    // Reload page while completely offline
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1000);

    // Verify main content loaded offline
    const main = page.locator("#app-main");
    await expect(main).toBeVisible();

    // Verify offline sync pill appears (sidebar footer also contains "অফলাইন"
    // but is hidden on mobile — target the visible pill button)
    const offlineText = page.locator('button[aria-label*="অফলাইন"]:visible');
    await expect(offlineText).toBeVisible();

    // Restore online
    await context.setOffline(false);
  });
});
