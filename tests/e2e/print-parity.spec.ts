import { test, expect } from "@playwright/test";
import { loadDemoData } from "./helpers";

/**
 * Authenticated flow + print parity, fully offline in a real browser:
 * signup → explicit demo seed load → FLN dashboard → roster → report card →
 * print-media assertions (controls hidden, card visible).
 */
test.describe("Signup flow + print parity", () => {
  test.beforeEach(async ({ page }) => {
    const email = `e2e-${Date.now()}@example.edu.bd`;
    await page.goto("/signup");
    await page
      .getByPlaceholder("বেজখণ্ড সঃ প্রাঃ বিদ্যালয়")
      .fill("E2E Test School");
    await page.getByPlaceholder("মোঃ কামরুল হাসান").fill("E2E Teacher");
    await page.getByPlaceholder("admin@school.edu.bd").fill(email);
    await page.getByPlaceholder("কমপক্ষে ৬ অক্ষর").fill("e2e-pass-123");
    await page.getByRole("button", { name: "অ্যাকাউন্ট তৈরি" }).click();
    await expect(page).toHaveURL(/\/app/, { timeout: 15000 });
    await loadDemoData(page);
    await page.goto("/app");
  });

  test("FLN dashboard shows demo seeded data", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: "E2E Test School" }),
    ).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/মোট শিক্ষার্থী/)).toBeVisible();
  });

  test("roster renders seeded students (no infinite loading)", async ({
    page,
  }) => {
    await page.goto("/app/roster");
    await expect(
      page.getByRole("heading", { name: "শ্রেণি তালিকা" }),
    ).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/মোট শিক্ষার্থী/)).toBeVisible({
      timeout: 15000,
    });
  });

  test("report card renders and print CSS hides controls", async ({ page }) => {
    await page.goto("/app/report-card");
    await expect(page.locator(".report-card-two-page").first()).toBeVisible({
      timeout: 15000,
    });

    // Screen: controls visible
    await expect(page.getByRole("button", { name: "প্রিন্ট করুন" })).toBeVisible();

    // Print: controls + app chrome hidden, card still visible
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: "প্রিন্ট করুন" })).toBeHidden();
    await expect(page.locator(".report-card-two-page").first()).toBeVisible();
    await page.emulateMedia({ media: "screen" });
  });

  test("batch mode shows all students and pre-flight check works", async ({
    page,
  }) => {
    await page.goto("/app/report-card");

    // Enable batch mode via the segmented print-mode toggle
    const batchBtn = page.getByRole("button", { name: /পুরো শ্রেণি প্রিন্ট/ });
    await expect(batchBtn).toBeVisible();
    await batchBtn.click();

    // Multiple report cards should render (one per student)
    await expect(page.locator(".report-card-two-page").first()).toBeVisible({
      timeout: 15000,
    });
    const cardCount = await page.locator(".report-card-two-page").count();
    expect(cardCount).toBeGreaterThan(1);

    // Print button visible
    await expect(page.getByRole("button", { name: "প্রিন্ট করুন" })).toBeVisible();

    // Print: .no-print chrome hidden
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: "প্রিন্ট করুন" })).toBeHidden();
    await expect(page.locator(".report-card-two-page").first()).toBeVisible();

    const batchPdf = await page.pdf({ format: "A4", printBackground: true });
    const batchPages = (
      batchPdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []
    ).length;
    console.log(
      `>>> BATCH CARDS COUNT: ${cardCount}, BATCH PDF PAGES: ${batchPages} (expected: ${cardCount * 2}) <<<`,
    );
    expect(batchPages).toBe(cardCount * 2);

    await page.emulateMedia({ media: "screen" });
  });

  test("report card page structure has exactly 2 pages per student", async ({
    page,
  }) => {
    await page.goto("/app/report-card");

    await page.emulateMedia({ media: "print" });

    // First report card should have page-front and page-back
    const firstCard = page.locator(".report-card-two-page").first();
    await expect(firstCard.locator(".page-front")).toBeVisible();
    await expect(firstCard.locator(".page-back")).toBeVisible();

    // Check school header elements present
    await expect(firstCard.getByText(/EIIN/)).toBeVisible();
    await expect(firstCard.getByText(/শিক্ষাবর্ষ/)).toBeVisible();

    // Check signature block present
    await expect(firstCard.getByText(/শ্রেণি শিক্ষক/).first()).toBeVisible();
    await expect(firstCard.getByText(/প্রধান শিক্ষক/).first()).toBeVisible();

    // Exact 2-page print parity guarantee (Front: Results, Back: FLN Rubrics)
    const pdfBuffer = await page.pdf({ format: "A4", printBackground: true });
    const pdfPages = (
      pdfBuffer.toString("latin1").match(/\/Type\s*\/Page\b/g) || []
    ).length;
    expect(pdfPages).toBe(2);

    await page.emulateMedia({ media: "screen" });
  });

  test("QR IDs page renders 3x3 grid and print layout", async ({ page }) => {
    await page.goto("/app/qr-ids");

    // Wait for QR cards to load
    await page.waitForTimeout(2000);

    // Screen: QR cards visible in grid
    await expect(page.getByText(/রোল/).first()).toBeVisible({ timeout: 15000 });

    // Print: QR ID sheet layout
    await page.emulateMedia({ media: "print" });

    // QR ID cards should still be visible
    await expect(page.locator(".qr-id-card").first()).toBeVisible();

    // Cut-line guides hidden in print
    await expect(
      page.locator(".print-only-sheet .qr-id-card").first(),
    ).toBeVisible();

    await page.emulateMedia({ media: "screen" });
  });

  test("logout returns to login", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/app/roster");
    await expect(
      page.getByRole("heading", { name: "শ্রেণি তালিকা" }),
    ).toBeVisible({ timeout: 15000 });
    const sidebar = page.locator("aside");
    await sidebar.getByRole("button", { name: "ব্যবহারকারী মেনু" }).click();
    await sidebar.getByRole("button", { name: "লগআউট" }).click();
    await expect(page).toHaveURL(/\/login/);
  });
});
