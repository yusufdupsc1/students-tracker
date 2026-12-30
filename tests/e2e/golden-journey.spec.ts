import { test, expect } from "@playwright/test";
import { signUpTestUser } from "./helpers";

test.describe("Golden Journey — Flagship End-to-End Release Gate", () => {
  test.beforeEach(async () => {
    test.setTimeout(180000);
  });

  test("Full Journey: Sign up → Add/Edit Student → Marks & FLN Rubric → Dashboard & Heatmap → Report Card (screen/print) → JSON Backup Export → Wipe & Restore → Offline Reload", async ({
    page,
    context,
  }, testInfo) => {
    // Track uncaught page errors across the entire lifecycle
    const errors: string[] = [];
    let isOfflinePhase = false;
    page.on("pageerror", (err) => errors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (
          !text.includes("ERR_ABORTED") &&
          !text.includes("favicon") &&
          !(isOfflinePhase && text.includes("ERR_INTERNET_DISCONNECTED"))
        ) {
          errors.push(text);
        }
      }
    });

    // -----------------------------------------------------------------------
    // 1. Sign up a fresh teacher account
    // -----------------------------------------------------------------------
    await signUpTestUser(page);
    await expect(page).toHaveURL(/\/app/);
    await expect(
      page
        .locator("#app-main")
        .getByRole("heading", { name: /স্বর্ণ ট্রাকিং স্কুল/ }),
    ).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/মোট শিক্ষার্থী/)).toBeVisible();

    // -----------------------------------------------------------------------
    // 2. Add Class 1 student via Roster
    // -----------------------------------------------------------------------
    await page.goto("/app/roster");
    await expect(
      page.getByRole("heading", { name: /শ্রেণি তালিকা/ }),
    ).toBeVisible({ timeout: 15000 });

    await page.getByRole("button", { name: /নতুন শিক্ষার্থী/ }).click();
    const modal = page.locator('[role="dialog"]');
    await expect(modal).toBeVisible();

    await modal.locator("select").first().selectOption("1");
    await modal.getByLabel(/রোল নম্বর/).fill("9999");
    await modal.getByLabel(/শিক্ষার্থীর পূর্ণ নাম/).fill("স্বর্ণ ছাত্র");
    await modal.getByLabel(/অভিভাবকের নাম/).fill("স্বর্ণ পিতা");
    await modal.getByLabel(/উপস্থিতির হার/).fill("95");

    await modal.getByRole("button", { name: /সংরক্ষণ করুন/ }).click();
    await expect(modal).not.toBeVisible();

    const studentEntry = page
      .locator("#app-main")
      .getByText(/স্বর্ণ ছাত্র/)
      .locator("visible=true")
      .first();
    await expect(studentEntry).toBeVisible({ timeout: 15000 });

    // -----------------------------------------------------------------------
    // 3. Edit student details and verify persistence
    // -----------------------------------------------------------------------
    await page
      .locator("#app-main")
      .getByRole("button", { name: "সম্পাদনা", exact: true })
      .locator("visible=true")
      .first()
      .click();
    await expect(modal).toBeVisible();

    await modal.getByLabel(/শিক্ষার্থীর পূর্ণ নাম/).fill("স্বর্ণ ছাত্র আপডেটেড");
    await modal.getByRole("button", { name: /সংরক্ষণ করুন/ }).click();
    await expect(modal).not.toBeVisible();

    const updatedEntry = page
      .locator("#app-main")
      .getByText(/স্বর্ণ ছাত্র আপডেটেড/)
      .locator("visible=true")
      .first();
    await expect(updatedEntry).toBeVisible({ timeout: 10000 });

    // -----------------------------------------------------------------------
    // 4. Enter term marks in Data Entry Console
    // -----------------------------------------------------------------------
    await page.goto("/app/data-entry?classId=1&term=term1");
    await expect(
      page.getByRole("heading", { name: /নম্বর এন্ট্রি|ডেটা এন্ট্রি কনসোল/ }),
    ).toBeVisible({ timeout: 15000 });

    const dataEntryRow = page.getByRole("row", { name: /স্বর্ণ ছাত্র আপডেটেড/ });
    await expect(dataEntryRow).toBeVisible({ timeout: 15000 });

    const markInput = dataEntryRow
      .locator('input[inputmode="decimal"]')
      .first();
    await markInput.fill("45");
    await markInput.blur();
    await page.waitForTimeout(800); // allow autosave debounce to settle

    // -----------------------------------------------------------------------
    // 5. Enter FLN Rubric evaluation
    // -----------------------------------------------------------------------
    await page.goto("/app/fln-entry?classId=1&subject=bangla&phase=baseline");
    await expect(
      page.getByRole("heading", { name: /FLN রুব্রিক নম্বর এন্ট্রি/ }),
    ).toBeVisible({ timeout: 15000 });

    const flnRow = page.getByRole("row", { name: /স্বর্ণ ছাত্র আপডেটেড/ });
    await expect(flnRow).toBeVisible({ timeout: 15000 });

    const rubricInput = flnRow.locator('input[type="text"]').first();
    await rubricInput.fill("3");
    await rubricInput.blur();

    const saveRubricBtn = page.getByRole("button", { name: /এখন সংরক্ষণ করুন/ });
    if (await saveRubricBtn.isEnabled()) {
      await saveRubricBtn.click();
      await page.waitForTimeout(600);
    }

    // -----------------------------------------------------------------------
    // 6. Verify Dashboard and Skill-Gap Heatmap reflect records
    // -----------------------------------------------------------------------
    await page.goto("/app/fln");
    await expect(page.getByRole("heading", { name: /FLN ককপিট/ })).toBeVisible({
      timeout: 15000,
    });
    await page.getByPlaceholder(/শিক্ষার্থীর নাম বা রোল খুঁজুন/).fill("স্বর্ণ ছাত্র");
    await expect(page.getByText("স্বর্ণ ছাত্র আপডেটেড")).toBeVisible({
      timeout: 10000,
    });

    await page.goto("/app/skill-gap?classId=1&subject=bangla");
    await expect(
      page.getByRole("heading", { name: /স্কিল-গ্যাপ হিটম্যাপ/ }),
    ).toBeVisible({ timeout: 15000 });
    await expect(page.locator("table")).toBeVisible();

    // -----------------------------------------------------------------------
    // 7. Open Report Card (screen + print emulation)
    // -----------------------------------------------------------------------
    await page.goto("/app/report-card?class=1&roll=9999");
    const reportCard = page.locator(".report-card-two-page");
    await expect(reportCard).toBeVisible({ timeout: 15000 });
    await expect(
      reportCard.getByText("স্বর্ণ ছাত্র আপডেটেড", { exact: true }).first(),
    ).toBeVisible({ timeout: 10000 });

    const bodyText = await page.locator("body").innerText();
    expect(bodyText).not.toContain("NaN");

    // Emulate print media & verify controls hide cleanly
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: /প্রিন্ট করুন/ })).toBeHidden();
    await expect(page.locator("#app-main")).toBeVisible();
    await page.emulateMedia({ media: "screen" });

    // -----------------------------------------------------------------------
    // 8. Export JSON Backup
    // -----------------------------------------------------------------------
    await page.goto("/app/import");
    await expect(
      page.getByRole("heading", { name: /ইমপোর্ট ও ব্যাকআপ/ }),
    ).toBeVisible({ timeout: 15000 });

    await page
      .getByRole("button", { name: "আন-এনক্রিপ্টেড ব্যাকআপ (.json)" })
      .click();
    const warningModal = page.locator('input[type="checkbox"]');
    await expect(warningModal).toBeVisible();
    await warningModal.check();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "ডাউনলোড নিশ্চিত করুন" }).click(),
    ]);

    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const suggestedName = download.suggestedFilename();
    const backupPath = testInfo.outputPath(suggestedName);
    await download.saveAs(backupPath);

    // -----------------------------------------------------------------------
    // 9. Wipe and Restore Backup
    // -----------------------------------------------------------------------
    // Wipe student records via Dexie client-side
    await page.evaluate(() => {
      return new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("bejkhonda-school");
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const idb = req.result;
          const tx = idb.transaction("students", "readwrite");
          const store = tx.objectStore("students");
          const clearReq = store.clear();
          clearReq.onsuccess = () => resolve();
          clearReq.onerror = () => reject(clearReq.error);
        };
      });
    });
    await page.waitForTimeout(500);

    // Verify student is gone on roster
    await page.goto("/app/roster");
    await expect(
      page.locator("#app-main").getByText(/স্বর্ণ ছাত্র আপডেটেড/),
    ).toBeHidden({ timeout: 10000 });

    // Return to Import and restore from the downloaded file
    await page.goto("/app/import");
    page.once("dialog", (dialog) => dialog.accept());

    const fileInput = page.locator(
      'input[aria-label="আন-এনক্রিপ্টেড ব্যাকআপ ফাইল নির্বাচন করুন"]',
    );
    await fileInput.setInputFiles(backupPath);

    const restoreCommitBtn = page.getByRole("button", {
      name: "পুনরুদ্ধার নিশ্চিত করুন",
    });
    await expect(restoreCommitBtn).toBeVisible({ timeout: 10000 });
    await restoreCommitBtn.click();

    const confirmDialog = page.getByRole("dialog", {
      name: "ব্যাকআপ পুনরুদ্ধার নিশ্চিত করুন",
    });
    await expect(confirmDialog).toBeVisible({ timeout: 10000 });
    await confirmDialog.getByRole("button", { name: "নিশ্চিত করুন" }).click();

    await expect(
      page.getByText("ব্যাকআপ থেকে ডেটা পুনরুদ্ধার করা হয়েছে।"),
    ).toBeVisible({ timeout: 15000 });

    // -----------------------------------------------------------------------
    // 10. Verify Offline Reload Preserves Every Record
    // -----------------------------------------------------------------------
    await page.goto("/app/roster");
    await expect(
      page
        .locator("#app-main")
        .getByText(/স্বর্ণ ছাত্র আপডেটেড/)
        .locator("visible=true")
        .first(),
    ).toBeVisible({ timeout: 15000 });

    // Ensure service worker is ready before disconnecting network
    await page.evaluate(async () => {
      if ("serviceWorker" in navigator) {
        await navigator.serviceWorker.ready.catch(() => {});
      }
    });

    isOfflinePhase = true;
    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });

    await expect(
      page
        .locator("#app-main")
        .getByText(/স্বর্ণ ছাত্র আপডেটেড/)
        .locator("visible=true")
        .first(),
    ).toBeVisible({ timeout: 15000 });
    await expect(page.locator("#app-main")).toBeVisible();
    await context.setOffline(false);
    isOfflinePhase = false;

    expect(errors).toHaveLength(0);
  });
});
