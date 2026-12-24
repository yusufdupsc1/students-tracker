import { test, expect, Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { loadDemoData } from "./helpers";

async function logViolations(route: string, page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  const seriousOrCritical = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );

  if (results.violations.length > 0) {
    console.log(
      `\n=================== AXE AUDIT FOR ${route} ===================`,
    );
    console.log(
      `Total Violations: ${results.violations.length} (Serious/Critical: ${seriousOrCritical.length})`,
    );
    results.violations.forEach((v) => {
      console.log(`[${v.impact?.toUpperCase()}] Rule: ${v.id} - ${v.help}`);
      v.nodes.forEach((n, idx) => {
        console.log(`  (${idx + 1}) Target: ${n.target.join(" ")}`);
        console.log(`      HTML: ${n.html.slice(0, 120)}`);
        console.log(`      Fix: ${n.failureSummary?.replace(/\n/g, " ")}`);
      });
    });
    console.log(
      `===============================================================\n`,
    );
  }

  return { all: results.violations, serious: seriousOrCritical };
}

async function loginAsUser(page: Page) {
  const email = `a11y-${Date.now()}-${Math.floor(Math.random() * 10000)}@school.edu.bd`;
  await page.goto("/signup");
  await page.waitForLoadState("domcontentloaded");
  await page
    .getByPlaceholder("বেজখণ্ড সঃ প্রাঃ বিদ্যালয়")
    .fill("বেজখণ্ড সঃ প্রাঃ বিদ্যালয়");
  await page.getByPlaceholder("মোঃ কামরুল হাসান").fill("মোঃ কামরুল হাসান");
  await page.getByPlaceholder("admin@school.edu.bd").fill(email);
  await page.getByPlaceholder("কমপক্ষে ৬ অক্ষর").fill("secret123");
  await page.getByRole("button", { name: "অ্যাকাউন্ট তৈরি" }).click();
  await page.waitForURL("**/app**", { timeout: 15000 });
  await expect(
    page.locator("aside:visible, nav:visible, header:visible").first(),
  ).toBeVisible({ timeout: 15000 });
  await page.waitForLoadState("networkidle");
}

test.describe("Automated WCAG 2.1 AA Audits on Key Routes", () => {
  test.beforeEach(async () => {
    test.setTimeout(120000);
  });

  test("1. Login Route A11y Audit", async ({ page }) => {
    await page.goto("/login");
    await page.waitForLoadState("networkidle");
    const { serious } = await logViolations("/login", page);
    expect(serious).toEqual([]);
  });

  test("2. Dashboard Route A11y Audit", async ({ page }) => {
    await loginAsUser(page);
    const { serious } = await logViolations("/app", page);
    expect(serious).toEqual([]);
  });

  test("3. Class Roster Route A11y Audit", async ({ page }) => {
    await loginAsUser(page);
    await page.goto("/app/roster");
    await page.waitForLoadState("networkidle");
    const { serious } = await logViolations("/app/roster", page);
    expect(serious).toEqual([]);
  });

  test("4. Report Card Route A11y Audit", async ({ page }) => {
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
    const { serious } = await logViolations("/app/report-card", page);
    expect(serious).toEqual([]);
  });

  test("5. Marks Entry Console Route A11y Audit", async ({ page }) => {
    await loginAsUser(page);
    await page.goto("/app/data-entry?classId=1&term=term1");
    await page.waitForLoadState("networkidle");
    const { serious } = await logViolations(
      "/app/data-entry?classId=1&term=term1",
      page,
    );
    expect(serious).toEqual([]);
  });

  test("6. Import & Backup Route A11y Audit", async ({ page }) => {
    await loginAsUser(page);
    await page.goto("/app/import");
    await page.waitForLoadState("networkidle");
    const { serious } = await logViolations("/app/import", page);
    expect(serious).toEqual([]);
  });

  test("7. Settings Route A11y Audit", async ({ page }) => {
    await loginAsUser(page);
    await page.goto("/app/settings");
    await page.waitForLoadState("networkidle");
    const { serious } = await logViolations("/app/settings", page);
    expect(serious).toEqual([]);
  });
});

test.describe("Keyboard Workflows and Focus Management", () => {
  test.beforeEach(async () => {
    test.setTimeout(120000);
  });

  test("Skip Link transfers focus directly to main content landmark", async ({
    page,
  }) => {
    await loginAsUser(page);

    const skipLink = page.locator("#skip-to-content");
    await expect(skipLink).toBeAttached();
    await skipLink.focus();
    await expect(skipLink).toBeFocused();

    // Press Enter to trigger skip link focus transfer
    await page.keyboard.press("Enter");

    // Verify focus moved to #app-main
    const activeId = await page.evaluate(() => document.activeElement?.id);
    expect(activeId).toBe("app-main");
  });

  test("Student Modal traps focus, closes on Escape, and restores focus", async ({
    page,
  }) => {
    await loginAsUser(page);
    await page.goto("/app/roster");
    await page.waitForLoadState("networkidle");

    const addBtn = page.locator('button:has-text("নতুন শিক্ষার্থী")');
    await expect(addBtn).toBeVisible();
    await addBtn.focus();
    await expect(addBtn).toBeFocused();

    // Open modal using keyboard
    await page.keyboard.press("Enter");

    const modal = page.locator(
      '[role="dialog"][aria-labelledby="student-modal-title"]',
    );
    await expect(modal).toBeVisible();

    // Verify modal has keyboard focus inside
    const isFocusInsideModal = await modal.evaluate((m) =>
      m.contains(document.activeElement),
    );
    expect(isFocusInsideModal).toBe(true);

    // Press Escape to dismiss modal
    await page.keyboard.press("Escape");
    await expect(modal).not.toBeVisible();

    // Verify focus is cleanly restored to the trigger button
    await expect(addBtn).toBeFocused();
  });

  test("WhatsApp Modal on Report Card supports keyboard trap, Escape and focus restoration", async ({
    page,
  }) => {
    await loginAsUser(page);
    // WhatsApp button only renders for a selected student — seed demo data first
    await loadDemoData(page);
    await page.goto("/app/report-card?classId=1&roll=1");
    await page.waitForLoadState("networkidle");

    const waBtn = page.locator('button:has-text("অভিভাবক বার্তা (WhatsApp)")');
    await expect(waBtn).toBeVisible();
    await waBtn.focus();
    await expect(waBtn).toBeFocused();

    // Open WhatsApp dialog via keyboard
    await page.keyboard.press("Enter");

    const waModal = page.locator(
      '[role="dialog"][aria-labelledby="wa-modal-title"]',
    );
    await expect(waModal).toBeVisible();

    // Verify focus is inside the dialog
    await expect
      .poll(async () =>
        waModal.evaluate((m) => m.contains(document.activeElement)),
      )
      .toBe(true);

    // Press Escape to close
    await page.keyboard.press("Escape");
    await expect(waModal).not.toBeVisible();

    // Verify focus is returned to trigger button
    await expect(waBtn).toBeFocused();
  });
});

test.describe("200% Zoom and Viewport Scaling Verification", () => {
  test.beforeEach(async () => {
    test.setTimeout(120000);
  });

  test("Report Card and controls remain accessible under 200% zoom simulation", async ({
    page,
  }) => {
    // 200% zoom on a standard 1280x800 desktop effectively yields a 640x400 CSS viewport
    await page.setViewportSize({ width: 640, height: 480 });
    await loginAsUser(page);
    // WhatsApp button only renders for a selected student — seed demo data first
    await loadDemoData(page);
    await page.goto("/app/report-card?classId=1&roll=1");
    await page.waitForLoadState("networkidle");

    // Essential controls must be visible, operable, and not clipped
    const printBtn = page.locator('button:has-text("প্রিন্ট করুন")');
    await expect(printBtn).toBeVisible();
    const printBox = await printBtn.boundingBox();
    expect(printBox).not.toBeNull();
    expect(printBox!.width).toBeGreaterThan(50);
    expect(printBox!.height).toBeGreaterThan(25);

    const waBtn = page.locator('button:has-text("অভিভাবক বার্তা (WhatsApp)")');
    await expect(waBtn).toBeVisible();
    await waBtn.click();

    const waModal = page.locator(
      '[role="dialog"][aria-labelledby="wa-modal-title"]',
    );
    await expect(waModal).toBeVisible();

    // Close button in modal must be reachable and clickable
    const closeBtn = page.locator('button[aria-label="বার্তা উইন্ডো বন্ধ করুন"]');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(waModal).not.toBeVisible();
  });
});
