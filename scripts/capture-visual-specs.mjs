#!/usr/bin/env node
/**
 * capture-visual-specs.mjs — Flagship 6 Key Screens Multi-Viewport Visual Capture
 * Captures 6 key screens (dashboard, student list, student detail, attendance/marks entry,
 * sync/conflict screen, settings) at 360, 768, 1280 in Light & Dark modes.
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const rootDir = "/home/neo/Music/students-tracker";
const distDir = path.join(rootDir, "dist");
const outDir = path.join(rootDir, "docs", "design", "screenshots", "specs");
const artDir = "/home/neo/.gemini/antigravity-cli/brain/06e5d3d3-393a-4416-a099-7a2382f3a332/screenshots/specs";

if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
if (!fs.existsSync(artDir)) fs.mkdirSync(artDir, { recursive: true });

const MIME = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

const server = http.createServer((req, res) => {
  let reqPath = decodeURI(req.url.split("?")[0]);
  if (reqPath === "/") reqPath = "/index.html";
  let filePath = path.join(distDir, reqPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, "index.html");
  }
  const ext = path.extname(filePath);
  res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
  fs.createReadStream(filePath).pipe(res);
});

const viewports = [
  { name: "360-mobile", width: 360, height: 640 },
  { name: "768-tablet", width: 768, height: 1024 },
  { name: "1280-desktop", width: 1280, height: 800 },
];

const themes = ["light", "dark"];

const screens = [
  { id: "dashboard", url: "/app/dashboard", title: "Dashboard" },
  { id: "student-list", url: "/app/roster", title: "Student List / Class Roster" },
  {
    id: "student-detail",
    url: "/app/roster",
    title: "Student Detail Modal",
    action: async (page) => {
      const btn = page.locator('button:has-text("নতুন শিক্ষার্থী")').first();
      if (await btn.count()) {
        await btn.click();
        await page.waitForTimeout(400);
      }
    },
  },
  { id: "attendance-marks", url: "/app/data-entry", title: "Attendance & Marks Entry" },
  { id: "sync-conflict", url: "/app/settings", title: "Sync & Storage Health" },
  { id: "settings", url: "/app/settings", title: "Settings" },
];

server.listen(4177, "127.0.0.1", async () => {
  console.log("Serving dist/ on http://127.0.0.1:4177 for Visual Spec Captures...");
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  try {
    for (const vp of viewports) {
      for (const theme of themes) {
        console.log(`\n======================================================`);
        console.log(`Viewport: ${vp.name} (${vp.width}x${vp.height}) | Theme: ${theme.toUpperCase()}`);
        console.log(`======================================================`);

        const ctx = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          deviceScaleFactor: 2,
        });

        const page = await ctx.newPage();

        // Seed authentication session so all protected /app routes render immediately
        await page.addInitScript(({ th }) => {
          localStorage.setItem(
            "bejkhonda-session",
            JSON.stringify({ id: "demo-teacher", email: "teacher@bejkhonda.edu.bd" })
          );
          localStorage.setItem(
            "bejkhonda-profile",
            JSON.stringify({
              id: "demo-teacher",
              full_name: "সহকারী শিক্ষক",
              role: "teacher",
              school: { id: "school-1", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
            })
          );
          if (th === "dark") {
            document.documentElement.classList.add("dark");
          } else {
            document.documentElement.classList.remove("dark");
          }
        }, { th: theme });

        for (const scr of screens) {
          await page.goto(`http://127.0.0.1:4177${scr.url}`, { waitUntil: "networkidle" });
          await page.waitForTimeout(400);

          if (theme === "dark") {
            await page.evaluate(() => document.documentElement.classList.add("dark"));
            await page.waitForTimeout(100);
          }

          if (scr.action) {
            await scr.action(page);
          }

          const fileName = `spec-${scr.id}-${vp.name}-${theme}.png`;
          const filePath = path.join(outDir, fileName);
          await page.screenshot({ path: filePath, fullPage: false });
          fs.copyFileSync(filePath, path.join(artDir, fileName));
          console.log(`  ✓ Captured ${fileName}`);
        }

        await ctx.close();
      }
    }

    await browser.close();
    server.close();
    console.log("\n✅ All 36 visual spec screenshots captured successfully.");
    process.exit(0);
  } catch (err) {
    console.error("❌ Visual spec capture error:", err);
    await browser.close();
    server.close();
    process.exit(1);
  }
});
