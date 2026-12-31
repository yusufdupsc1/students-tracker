import { test, expect } from "@playwright/test";
import { signUpTestUser } from "./helpers";

/**
 * Multi-School Production Smoke Suite (v3.7.0)
 * Covers the production audit checklist across desktop & mobile:
 *  1. Landing footer policy/help modals + direct /verify link
 *  2. Login inline password-reset panel & password "দেখুন" button alignment
 *  3. New school registration -> Signup live school directory -> Teacher join flow
 *  4. Public QR credential verification (/verify)
 *  5. Password reset recovery route (/reset-password)
 */
test.describe("Multi-school production smoke tests", () => {
  test("landing footer exposes /verify link and interactive policy/help modals", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("domcontentloaded");

    const footer = page.locator("footer");
    await expect(footer).toBeVisible();

    const docs = [
      { button: "গোপনীয়তা নীতি", title: "গোপনীয়তা ও ডেটা সুরক্ষা নীতি" },
      { button: "শর্তাবলি", title: "ব্যবহারের শর্তাবলি" },
      { button: "সহায়তা", title: "সহায়তা ও দ্রুত নির্দেশিকা" },
    ];

    for (const doc of docs) {
      await footer.getByRole("button", { name: doc.button }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByRole("heading", { name: doc.title }),
      ).toBeVisible();
      await dialog.getByRole("button", { name: "বুঝেছি" }).click();
      await expect(dialog).toBeHidden();
    }

    await footer.getByRole("link", { name: "সনদ যাচাই" }).click();
    await expect(page).toHaveURL(/\/verify/);
    await expect(
      page.getByRole("heading", { name: "সনদপত্র ও আইডি কার্ড যাচাই" }),
    ).toBeVisible();
  });

  test("login password toggle stays aligned inside input when reset panel opens", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.waitForLoadState("domcontentloaded");

    const passwordInput = page.locator("#login-password");
    const toggleBtn = page.getByRole("button", {
      name: /পাসওয়ার্ড প্রদর্শন করুন|পাসওয়ার্ড আড়াল করুন/,
    });

    await expect(passwordInput).toBeVisible();
    await expect(toggleBtn).toBeVisible();

    const assertToggleInsideInput = async () => {
      const inputBox = await passwordInput.boundingBox();
      const btnBox = await toggleBtn.boundingBox();
      expect(inputBox).not.toBeNull();
      expect(btnBox).not.toBeNull();
      if (inputBox && btnBox) {
        expect(btnBox.y).toBeGreaterThanOrEqual(inputBox.y - 2);
        expect(btnBox.y + btnBox.height).toBeLessThanOrEqual(
          inputBox.y + inputBox.height + 2,
        );
      }
    };

    await assertToggleInsideInput();

    await page.getByRole("button", { name: "পাসওয়ার্ড ভুলে গেছেন?" }).click();
    await expect(page.getByLabel("পাসওয়ার্ড রিসেট ইমেইল")).toBeVisible();
    await assertToggleInsideInput();

    await expect(passwordInput).toHaveAttribute("type", "password");
    await toggleBtn.click();
    await expect(passwordInput).toHaveAttribute("type", "text");
    await toggleBtn.click();
    await expect(passwordInput).toHaveAttribute("type", "password");
  });

  test("new school appears in signup directory for teacher join flow", async ({
    page,
  }) => {
    const schoolName = "পদ্মা সরকারি প্রাথমিক বিদ্যালয়";
    await signUpTestUser(page, {
      schoolName,
      fullName: "প্রধান শিক্ষক পদ্মা",
      email: `head-${Date.now()}@padmagps.edu.bd`,
    });

    // Clear active session while keeping local school registry intact
    await page.evaluate(() => {
      localStorage.removeItem("bejkhonda-session");
      sessionStorage.clear();
    });

    await page.goto("/signup");
    await page.waitForLoadState("domcontentloaded");

    const joinTab = page.getByRole("tab", {
      name: "বিদ্যমান বিদ্যালয়ে যোগ দিন",
    });
    const createTab = page.getByRole("tab", {
      name: "নতুন বিদ্যালয় চালু করুন",
    });
    await expect(joinTab).toBeVisible();
    await expect(createTab).toBeVisible();

    await joinTab.click();
    await expect(joinTab).toHaveAttribute("aria-selected", "true");

    const schoolSelect = page.locator("select").first();
    if (await schoolSelect.isVisible()) {
      const optionsText = await schoolSelect.innerText();
      expect(optionsText).toContain(schoolName);
    }

    await page.getByRole("button", { name: /অ্যাকাউন্ট তৈরি/ }).click();
    await expect(page).toHaveURL(/\/signup/);
  });

  test("public /verify page handles lookup and invalid IDs gracefully", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(String(err)));

    await page.goto("/verify");
    await page.waitForLoadState("domcontentloaded");

    await expect(
      page.getByRole("heading", { name: "সনদপত্র ও আইডি কার্ড যাচাই" }),
    ).toBeVisible();

    const idInput = page.getByLabel("শিক্ষার্থীর আইডি");
    await expect(idInput).toBeVisible();

    await idInput.fill("NON_EXISTENT_999");
    await page.getByRole("button", { name: "যাচাই করুন" }).click();

    await expect(
      page.locator('[role="alert"], [role="status"]').first(),
    ).toBeVisible({ timeout: 10000 });
    expect(pageErrors).toHaveLength(0);
  });

  test("/reset-password renders safely without a recovery token", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(String(err)));

    await page.goto("/reset-password");
    await page.waitForLoadState("domcontentloaded");

    await expect(
      page.getByRole("heading", { name: "নতুন পাসওয়ার্ড সেট করুন" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /লগইনে ফিরুন|লগইন পেজ/ }).first(),
    ).toBeVisible();
    expect(pageErrors).toHaveLength(0);
  });
});
