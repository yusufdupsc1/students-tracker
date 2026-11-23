#!/usr/bin/env node
/**
 * capture-typography-lab.mjs — Automated visual capture of typography lab across platforms
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const rootDir = "/home/neo/Music/students-tracker";
const distDir = path.join(rootDir, "dist");
const outDir = path.join(rootDir, "docs", "design", "screenshots");
const artDir = "/home/neo/.gemini/antigravity-cli/brain/06e5d3d3-393a-4416-a099-7a2382f3a332/screenshots";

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

server.listen(4175, "127.0.0.1", async () => {
  console.log("Serving dist/ on http://127.0.0.1:4175");
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const targets = [
    {
      name: "android-chrome",
      viewport: { width: 360, height: 640 },
      dpr: 2,
      userAgent: "Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
    },
    {
      name: "ios-safari",
      viewport: { width: 390, height: 844 },
      dpr: 3,
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1",
    },
    {
      name: "desktop",
      viewport: { width: 1280, height: 800 },
      dpr: 2,
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    },
  ];

  try {
    for (const target of targets) {
      console.log(`\nCapturing target: ${target.name} (${target.viewport.width}x${target.viewport.height})...`);
      const ctx = await browser.newContext({
        viewport: target.viewport,
        deviceScaleFactor: target.dpr,
        userAgent: target.userAgent,
      });
      const page = await ctx.newPage();

      await page.goto("http://127.0.0.1:4175/typography-lab", { waitUntil: "networkidle" });
      await page.waitForTimeout(800); // Wait for webfonts to fully paint

      // Capture overview
      const overviewFile = `typolab-overview-${target.name}.png`;
      const overviewPath = path.join(outDir, overviewFile);
      await page.screenshot({ path: overviewPath, fullPage: false });
      fs.copyFileSync(overviewPath, path.join(artDir, overviewFile));
      console.log(`  ✓ Saved ${overviewFile}`);

      // Capture Hind Siliguri specific section
      const hindSection = page.locator("#candidate-hind");
      if (await hindSection.count()) {
        const hindFile = `typolab-hind-${target.name}.png`;
        const hindPath = path.join(outDir, hindFile);
        await hindSection.screenshot({ path: hindPath });
        fs.copyFileSync(hindPath, path.join(artDir, hindFile));
        console.log(`  ✓ Saved ${hindFile}`);
      }

      // Capture Noto Sans Bengali section
      const notoSection = page.locator("#candidate-noto");
      if (await notoSection.count()) {
        const notoFile = `typolab-noto-${target.name}.png`;
        const notoPath = path.join(outDir, notoFile);
        await notoSection.screenshot({ path: notoPath });
        fs.copyFileSync(notoPath, path.join(artDir, notoFile));
        console.log(`  ✓ Saved ${notoFile}`);
      }

      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
    console.log("\nTypography lab screenshots capture complete.");
  }
});
