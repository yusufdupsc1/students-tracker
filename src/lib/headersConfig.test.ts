import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const rootDir = path.resolve(__dirname, "../..");

describe("HTTP security, caching, and robots header configs", () => {
  const nginxConf = fs.readFileSync(path.join(rootDir, "nginx.conf"), "utf8");
  const snippetConf = fs.readFileSync(
    path.join(rootDir, "nginx-security-headers.conf"),
    "utf8",
  );
  const dockerfile = fs.readFileSync(path.join(rootDir, "Dockerfile"), "utf8");
  const vercelJson = JSON.parse(
    fs.readFileSync(path.join(rootDir, "vercel.json"), "utf8"),
  ) as {
    headers: Array<{
      source: string;
      headers: Array<{ key: string; value: string }>;
    }>;
  };
  const viteConfig = fs.readFileSync(
    path.join(rootDir, "vite.config.ts"),
    "utf8",
  );

  it("defines shared security-headers snippet and copies it in Dockerfile", () => {
    expect(snippetConf).toContain('add_header X-Frame-Options "DENY" always;');
    expect(snippetConf).toContain(
      'add_header X-Content-Type-Options "nosniff" always;',
    );
    expect(snippetConf).toContain("Content-Security-Policy");
    expect(dockerfile).toContain("/etc/nginx/snippets/security-headers.conf");
  });

  it("includes security-headers snippet in EVERY NGINX location block using add_header", () => {
    const locationBlocks = [
      ...nginxConf.matchAll(/location\s+[^{]+\{([\s\S]*?)\n\s*\}/g),
    ];
    expect(locationBlocks.length).toBeGreaterThanOrEqual(8);

    for (const match of locationBlocks) {
      const body = match[1];
      if (body && body.includes("add_header")) {
        expect(body).toContain(
          "include /etc/nginx/snippets/security-headers.conf;",
        );
      }
    }
  });

  it("applies 1y immutable ONLY to /assets/ and no-cache to sw.js, registerSW.js, manifest, index.html", () => {
    const nonCommentNginx = nginxConf
      .split("\n")
      .filter((line) => !line.trim().startsWith("#"))
      .join("\n");
    const locationBlocks = [
      ...nonCommentNginx.matchAll(/location\s+([^{]+)\{([\s\S]*?)\n\s*\}/g),
    ];
    const immutableLocations = locationBlocks
      .filter(([, , body]) => Boolean(body) && /\bimmutable\b/.test(body ?? ""))
      .map(([, loc]) => (loc ?? "").trim());
    expect(immutableLocations).toEqual(["^~ /assets/"]);

    for (const noCacheLoc of [
      "location = /sw.js",
      "location = /registerSW.js",
      "location = /manifest.webmanifest",
      "location = /index.html",
    ]) {
      expect(nonCommentNginx).toContain(noCacheLoc);
    }
    expect(nonCommentNginx).not.toContain("stale-while-revalidate");
  });

  it("enforces X-Robots-Tag on /app and /app/* in both nginx.conf and vercel.json without stale-while-revalidate", () => {
    expect(nginxConf).toContain("location ~* ^/(app|login|signup)(/|$)");
    expect(nginxConf).toContain(
      'add_header X-Robots-Tag "noindex, nofollow, noarchive" always;',
    );

    const bySource = new Map(
      vercelJson.headers.map((entry) => [
        entry.source,
        new Map(entry.headers.map((h) => [h.key.toLowerCase(), h.value])),
      ]),
    );

    expect(bySource.get("/app")?.get("x-robots-tag")).toBe(
      "noindex, nofollow, noarchive",
    );
    expect(bySource.get("/app/(.*)")?.get("x-robots-tag")).toBe(
      "noindex, nofollow, noarchive",
    );
    expect(bySource.get("/assets/(.*)")?.get("cache-control")).toContain(
      "immutable",
    );
    for (const pathKey of [
      "/",
      "/sw.js",
      "/registerSW.js",
      "/manifest.webmanifest",
      "/index.html",
    ]) {
      const cc = bySource.get(pathKey)?.get("cache-control") ?? "";
      expect(cc).toContain("no-cache");
      expect(cc).not.toContain("stale-while-revalidate");
      expect(cc).not.toContain("immutable");
    }
  });

  it("keeps Content-Security-Policy identical across vercel.json and nginx snippet, and allows Supabase sync origins", () => {
    const vercelCsp = vercelJson.headers
      .find((entry) => entry.source === "/(.*)")
      ?.headers.find(
        (h) => h.key.toLowerCase() === "content-security-policy",
      )?.value;
    const nginxCsp = snippetConf.match(
      /Content-Security-Policy "([^"]+)"/,
    )?.[1];

    expect(vercelCsp).toBeTruthy();
    expect(nginxCsp).toBe(vercelCsp);
    // Outbox sync talks to PostgREST/Realtime of the configured Supabase
    // project; 'self' alone CSP-blocked every sync fetch in production.
    expect(vercelCsp).toContain("https://*.supabase.co");
    expect(vercelCsp).toContain("wss://*.supabase.co");
  });

  it("disables duplicate registerSW injection in vite.config.ts and uses prompt updates", () => {
    // 'prompt': updating must never swap chunks under an open entry session.
    expect(viteConfig).toMatch(/registerType:\s*['"]prompt['"]/);
    expect(viteConfig).not.toMatch(/registerType:\s*['"]autoUpdate['"]/);
    expect(viteConfig).toContain("injectRegister: false");
    // Precache is shell-only; lazy chunks are runtime-cached by sw.ts.
    expect(viteConfig).toMatch(
      /globPatterns:\s*\[\s*['"]\*\*\/\*\.\{html,webmanifest,png,svg,ico\}['"]\s*\]/,
    );
  });

  it("enforces strict script-src without unsafe-inline, sin1 Vercel region, and non-root Docker", () => {
    const vercelCsp = vercelJson.headers
      .find((entry) => entry.source === "/(.*)")
      ?.headers.find(
        (h) => h.key.toLowerCase() === "content-security-policy",
      )?.value;
    expect(vercelCsp).toContain("script-src 'self';");
    expect(vercelCsp).not.toContain("script-src 'self' 'unsafe-inline'");
    const rawVercel = JSON.parse(
      fs.readFileSync(path.join(rootDir, "vercel.json"), "utf8"),
    ) as { regions?: string[] };
    expect(rawVercel.regions).toEqual(["sin1"]);
    expect(dockerfile).toContain("nginxinc/nginx-unprivileged:alpine");
    expect(dockerfile).toContain("EXPOSE 8080");
    expect(nginxConf).toContain("listen 8080;");
    expect(nginxConf).toContain("include /etc/nginx/mime.types;");
  });

  it("allows same-origin camera=(self) in Permissions-Policy for student photo, seal & signature capture", () => {
    const vercelPerm = vercelJson.headers
      .find((entry) => entry.source === "/(.*)")
      ?.headers.find(
        (h) => h.key.toLowerCase() === "permissions-policy",
      )?.value;
    expect(vercelPerm).toContain("camera=(self)");
    expect(vercelPerm).not.toContain("camera=()");
    expect(snippetConf).toContain("camera=(self)");
  });
});
