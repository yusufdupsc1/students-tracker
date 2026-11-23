#!/usr/bin/env node
/**
 * simulate-colorblindness.mjs — Flagship Color Vision Deficiency (CVD) Simulator
 * Tests status indications and charts under Protanopia, Deuteranopia, and Tritanopia.
 * Uses Chrome DevTools Protocol Emulation.setEmulatedVisionDeficiency.
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const rootDir = "/home/neo/Music/students-tracker";
const distDir = path.join(rootDir, "dist");
const outDir = path.join(rootDir, "docs", "design", "screenshots", "colorblind");
const artDir = "/home/neo/.gemini/antigravity-cli/brain/06e5d3d3-393a-4416-a099-7a2382f3a332/screenshots/colorblind";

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

server.listen(4176, "127.0.0.1", async () => {
  console.log("Serving dist/ on http://127.0.0.1:4176 for Color-Blind Simulation...");
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const deficiencies = [
    { type: "none", label: "baseline-normal" },
    { type: "protanopia", label: "protanopia-red-weak" },
    { type: "deuteranopia", label: "deuteranopia-green-weak" },
    { type: "tritanopia", label: "tritanopia-blue-weak" },
  ];

  const pagesToTest = [
    { path: "/tokens-showcase", name: "tokens-palette-and-badges" },
    { path: "/app", name: "dashboard-status-cards" },
    { path: "/app/skill-gap", name: "skill-gap-heatmap" },
  ];

  try {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 2,
    });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);

    for (const testPage of pagesToTest) {
      console.log(`\nNavigating to ${testPage.name} (${testPage.path})...`);
      await page.goto(`http://127.0.0.1:4176${testPage.path}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(600);

      for (const def of deficiencies) {
        if (def.type === "none") {
          await cdp.send("Emulation.setEmulatedVisionDeficiency", { type: "none" });
        } else {
          await cdp.send("Emulation.setEmulatedVisionDeficiency", { type: def.type });
        }
        await page.waitForTimeout(300);

        const fileName = `cvd-${testPage.name}-${def.label}.png`;
        const filePath = path.join(outDir, fileName);
        await page.screenshot({ path: filePath, fullPage: false });
        fs.copyFileSync(filePath, path.join(artDir, fileName));
        console.log(`  ✓ Captured ${fileName}`);
      }
    }

    await browser.close();
    server.close();
    console.log("\n✅ Color vision deficiency simulation completed successfully.");
    process.exit(0);
  } catch (err) {
    console.error("❌ CVD simulation error:", err);
    await browser.close();
    server.close();
    process.exit(1);
  }
});
