#!/usr/bin/env node
/**
 * capture-audit-screenshots.mjs — Capture audit screenshots across 360, 768, 1280 viewports
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const outDir = path.join(rootDir, "docs", "design", "screenshots");

if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

// Simple MIME lookup
const MIME = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

// Static server for dist/
function startServer(port = 4173) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let reqPath = decodeURI(req.url.split("?")[0]);
      if (reqPath === "/") reqPath = "/index.html";
      let filePath = path.join(distDir, reqPath);

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, "index.html");
      }

      const ext = path.extname(filePath);
      const contentType = MIME[ext] || "application/octet-stream";
      res.setHeader("Content-Type", contentType);
      fs.createReadStream(filePath).pipe(res);
    });

    server.listen(port, "127.0.0.1", () => {
      resolve(server);
    });
  });
}

async function capture() {
  const server = await startServer(4173);
  console.log("Serving dist/ on http://127.0.0.1:4173");

  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const viewports = [
    { name: "360-mobile", width: 360, height: 640 },
    { name: "768-tablet", width: 768, height: 1024 },
    { name: "1280-desktop", width: 1280, height: 800 },
  ];

  const routes = [
    { name: "landing", path: "/" },
    { name: "dashboard", path: "/app" },
    { name: "fln-cockpit", path: "/app/fln" },
    { name: "data-entry", path: "/app/data-entry" },
    { name: "report-card", path: "/app/report-card" },
  ];

  try {
    for (const vp of viewports) {
      console.log(`\nCapturing viewports: ${vp.name} (${vp.width}x${vp.height})...`);
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 2,
      });
      const page = await context.newPage();

      // Seed a dummy session so /app routes render authenticated
      await page.addInitScript(() => {
        localStorage.setItem(
          "bejkhonda-session",
          JSON.stringify({ id: "demo-user", email: "teacher@bejkhonda.edu.bd" })
        );
        localStorage.setItem(
          "bejkhonda-profile",
          JSON.stringify({
            id: "demo-user",
            full_name: "সহকারী শিক্ষক",
            role: "teacher",
            school: { name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
          })
        );
      });

      for (const route of routes) {
        const url = `http://127.0.0.1:4173${route.path}`;
        await page.goto(url, { waitUntil: "networkidle" });
        await page.waitForTimeout(600); // allow chart/layout animations to settle

        const fileName = `${route.name}-${vp.name}.png`;
        const filePath = path.join(outDir, fileName);
        await page.screenshot({ path: filePath, fullPage: false });
        console.log(`  ✓ Saved ${fileName}`);
      }
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
    console.log("\nAll audit screenshots successfully captured in docs/design/screenshots/");
  }
}

capture().catch((err) => {
  console.error("Screenshot capture failed:", err);
  process.exit(1);
});
