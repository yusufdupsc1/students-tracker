import { test, expect } from "@playwright/test"
import { signUpTestUser } from "./helpers"

test.describe("Golden Journey — Teacher Lifecycle", () => {
  test.beforeEach(async () => {
    test.setTimeout(120000)
  })

  test(
    "signup → add Class 1 student → report card → import → offline reload",
    async ({ page, context }) => {
      // Track uncaught page errors across the whole journey (incl. offline reload).
      const errors: string[] = []
      page.on("pageerror", (err) => errors.push(String(err)))
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          const text = msg.text()
          if (!text.includes("ERR_ABORTED")) errors.push(text)
        }
      })

      // 1. Sign up a fresh user → lands on /app (FLN Command Center) with seeded data visible.
      await signUpTestUser(page)
      await expect(page).toHaveURL(/\/app/)
      await expect(
        page.getByRole("heading", { name: /FLN COMMAND CENTER/ }),
      ).toBeVisible()
      await expect(page.getByText(/মোট শিক্ষার্থী/)).toBeVisible()

      // 2. Visit /app/roster → open "নতুন শিক্ষার্থী" modal → add a Class 1 student → appears in roster.
      await page.goto("/app/roster")
      await expect(
        page.getByRole("heading", { name: /শ্রেণি তালিকা/ }),
      ).toBeVisible()

      await page.getByRole("button", { name: /নতুন শিক্ষার্থী/ }).click()
      const modal = page.locator('[role="dialog"]')
      await expect(modal).toBeVisible()

      await page.getByLabel(/শ্রেণি/).selectOption("1")
      await page.getByLabel(/রোল নম্বর/).fill("9999")
      await page.getByLabel(/শিক্ষার্থীর পূর্ণ নাম/).fill("স্বর্ণ ছাত্র")
      await page.getByLabel(/অভিভাবকের নাম/).fill("স্বর্ণ পিতা")
      await page.getByLabel(/উপস্থিতির হার/).fill("95")

      await page.getByRole("button", { name: /সংরক্ষণ করুন/ }).click()

      await expect(modal).not.toBeVisible()
      await expect(page.getByText("স্বর্ণ ছাত্র")).toBeVisible({ timeout: 10000 })

      // 3. Visit /app/report-card → .report-card-two-page renders without NaN;
      //    print emulation hides controls.
      await page.goto("/app/report-card")
      await expect(page.locator(".report-card-two-page")).toBeVisible()

      const bodyText = await page.locator("body").innerText()
      expect(bodyText).not.toContain("NaN")

      await page.emulateMedia({ media: "print" })
      await expect(
        page.getByRole("button", { name: /প্রিন্ট করুন/ }),
      ).toBeHidden()
      await expect(page.locator("#app-main")).toBeVisible()
      await page.emulateMedia({ media: "screen" })

      // 4. Visit /app/import → backup & import controls render cleanly.
      await page.goto("/app/import")
      await expect(
        page.getByRole("heading", { name: /ইমপোর্ট ও ব্যাকআপ/ }),
      ).toBeVisible()
      await expect(page.locator('input[type="file"]')).toBeVisible()

      // 5. Reload offline → #app-main still renders with zero uncaught page errors.
      await context.setOffline(true)
      await page.reload({ waitUntil: "domcontentloaded" })
      await expect(page.locator("#app-main")).toBeVisible()
      await context.setOffline(false)

      expect(errors).toHaveLength(0)
    },
  )
})
