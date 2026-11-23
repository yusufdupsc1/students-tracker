#!/usr/bin/env node
/**
 * measure-cls.mjs — PerformanceObserver Cumulative Layout Shift (CLS) Validator
 * Measures layout shift during page load, font swap, and DOM hydration.
 * Fails if CLS exceeds Google Core Web Vitals good threshold (0.1) or flagship target (0.05).
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const rootDir = "/home/neo/Music/students-tracker";
const distDir = path.join(rootDir, "dist");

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
  console.log("Serving dist/ on http://127.0.0.1:4176 for CLS trace measurement...");
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const routes = [
    { name: "Landing (Public)", path: "/" },
    { name: "FLN Live Cockpit", path: "/app/fln" },
    { name: "Typography Lab", path: "/typography-lab" },
    { name: "Data Entry Console", path: "/app/data-entry" },
    { name: "Report Card", path: "/app/report-card" },
  ];

  console.log("================================================================================");
  console.log("       FLAGSHIP DESIGN CONSTITUTION — ZERO-CLS VERIFIER                         ");
  console.log("================================================================================");
  console.log(String("Route / Page").padEnd(35) + String("Target").padEnd(12) + String("Measured CLS").padEnd(16) + "Status");
  console.log("--------------------------------------------------------------------------------");

  let failed = 0;
  try {
    for (const route of routes) {
      const ctx = await browser.newContext({
        viewport: { width: 360, height: 640 }, // test on mobile viewport
        deviceScaleFactor: 2,
      });
      const page = await ctx.newPage();

      // Seed local storage for auth
      await page.addInitScript(() => {
        window.__cls = 0;
        try {
          const po = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (!entry.hadRecentInput) {
                window.__cls += entry.value;
              }
            }
          });
          po.observe({ type: "layout-shift", buffered: true });
        } catch {}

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

      await page.goto(`http://127.0.0.1:4176${route.path}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(1000); // Allow fonts and animations to settle

      const cls = await page.evaluate(() => window.__cls || 0);
      const passed = cls <= 0.05;
      if (!passed) failed++;

      const statusBadge = passed ? "PASS (Zero CLS)" : "FAIL (> 0.05)";
      console.log(
        route.name.padEnd(35) +
        "<= 0.05".padEnd(12) +
        `${cls.toFixed(4)}`.padEnd(16) +
        statusBadge
      );

      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }

  console.log("================================================================================");
  if (failed === 0) {
    console.log("✅ All pages demonstrate zero / near-zero CLS (< 0.05) on font swap and load.\n");
    process.exit(0);
  } else {
    console.error(`❌ ${failed} pages exceeded the CLS budget.\n`);
    process.exit(1);
  }
});
