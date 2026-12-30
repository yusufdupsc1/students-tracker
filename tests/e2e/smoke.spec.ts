import { test, expect } from "@playwright/test";

// NOTE: these assertions track the CURRENT UI copy. If Landing/Login/Signup
// headings change, update the selectors here (stale selectors silently broke
// this suite before — every string below was verified against the live pages).

test.describe("Application smoke tests", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("homepage loads without errors", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: /সরকারি প্রাথমিক বিদ্যালয়ের/ }),
    ).toBeVisible();
    await expect(page.locator("text=বিনামূল্যে শুরু করুন").first()).toBeVisible();
  });

  test("login page loads", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "স্বাগতম" })).toBeVisible();
    await expect(page.getByRole("button", { name: /লগইন/ })).toBeVisible();
  });

  test("signup page loads", async ({ page }) => {
    await page.goto("/signup");
    // Fresh DB shows first-run admin setup heading; seeded DB shows teacher signup.
    await expect(
      page.getByRole("heading", { name: /অ্যাকাউন্ট তৈরি|অ্যাডমিন সেটআপ/ }),
    ).toBeVisible();
  });

  test("protected routes redirect to login when signed out", async ({
    page,
  }) => {
    await page.goto("/app/roster");
    await expect(page).toHaveURL(/\/login/);
  });

  test("no console errors or failed requests on public pages", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(String(err)));
    page.on("requestfailed", (req) => {
      const failure = req.failure()?.errorText || "";
      if (failure.includes("ERR_ABORTED")) return;
      errors.push(`requestfailed: ${req.url()} (${failure})`);
    });
    page.on("response", (res) => {
      if (res.status() >= 400)
        errors.push(`http ${res.status()}: ${res.url()}`);
    });

    const pages = ["/", "/login", "/signup"];
    for (const route of pages) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(500);
    }

    expect(errors).toHaveLength(0);
  });
});
