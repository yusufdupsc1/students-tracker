#!/usr/bin/env node
/**
 * Batch Student Photo Optimizer (<= 30 KB) — Minimizes Supabase storage & egress load
 * across all schools.
 *
 * Usage:
 *   1. Optimize a folder of student photos (JPG/PNG/WebP):
 *      npm run photos:optimize -- <input-dir> [output-dir] [--max-kb=30]
 *
 *   2. Optimize embedded student photos inside a JSON backup file:
 *      npm run photos:optimize -- --backup <input.json> [output.json] [--max-kb=30]
 *
 *   3. Audit & shrink oversized student photos already stored in Supabase (all schools):
 *      npm run photos:optimize -- --supabase [--dry-run] [--max-kb=30]
 *
 * Supported image engines (auto-detected):
 *   - sharp (npm package, if installed)
 *   - python3 + Pillow (PIL)
 *   - ffmpeg
 *   - ImageMagick (magick / convert)
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const DEFAULT_MAX_KB = 30;
const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".bmp"]);
const DIMENSION_STEPS = [200, 160, 128, 96, 80];
const QUALITY_STEPS = [80, 70, 60, 50, 42, 34, 26];

function printHelp() {
  console.log(`
Student Photo Optimizer (<= ${DEFAULT_MAX_KB} KB cap for Supabase load minimization)

Usage:
  npm run photos:optimize -- <input-dir> [output-dir] [--max-kb=30]
  npm run photos:optimize -- --backup <backup.json> [output.json] [--max-kb=30]
  npm run photos:optimize -- --supabase [--dry-run] [--max-kb=30]

Options:
  --max-kb=<N>   Maximum photo size in KB (default: 30)
  --backup       Optimize students[].photoUrl DataURLs inside a JSON backup
  --supabase     Audit & shrink oversized public.students.photo_url rows in Supabase
  --dry-run      Report oversized Supabase photos without writing updates
  --help, -h     Show this help message
`);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  let mode = "folder";
  let dryRun = false;
  let maxKb = DEFAULT_MAX_KB;
  const positional = [];

  for (const arg of args) {
    if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    } else if (arg === "--backup") {
      mode = "backup";
    } else if (arg === "--supabase") {
      mode = "supabase";
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg.startsWith("--max-kb=")) {
      const parsed = Number(arg.slice("--max-kb=".length));
      if (!Number.isFinite(parsed) || parsed < 5 || parsed > 100) {
        console.error("Error: --max-kb must be a number between 5 and 100.");
        process.exit(1);
      }
      maxKb = parsed;
    } else {
      positional.push(arg);
    }
  }

  return {
    mode,
    dryRun,
    maxBytes: Math.round(maxKb * 1024),
    maxKb,
    positional,
  };
}

function loadEnvLocal() {
  const env = { ...process.env };
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return env;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!env[key]) env[key] = val;
  }
  return env;
}

function decodeDataUrl(dataUrl) {
  if (typeof dataUrl !== "string") return null;
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i.exec(
    dataUrl.trim(),
  );
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], "base64");
  return { mime, buffer };
}

function encodeJpegDataUrl(buffer) {
  return `data:image/jpeg;base64,${buffer.toString("base64")}`;
}

function hasCmd(cmd, args = ["--version"]) {
  const res = spawnSync(cmd, args, { stdio: "ignore" });
  return res.status === 0;
}

function hasPythonPillow() {
  const res = spawnSync("python3", ["-c", "import PIL.Image"], {
    stdio: "ignore",
  });
  return res.status === 0;
}

async function detectEngine() {
  try {
    const mod = await import("sharp");
    return { name: "sharp", sharp: mod.default ?? mod };
  } catch {
    // Fallback to system tools
  }
  if (hasPythonPillow()) return { name: "pillow" };
  if (hasCmd("magick", ["-version"])) return { name: "magick" };
  if (hasCmd("convert", ["-version"])) return { name: "convert" };
  if (hasCmd("ffmpeg", ["-version"])) return { name: "ffmpeg" };
  return null;
}

async function compressBufferWithSharp(sharp, inputBuffer, maxBytes) {
  let best = null;
  for (const size of DIMENSION_STEPS) {
    for (const quality of QUALITY_STEPS) {
      const out = await sharp(inputBuffer)
        .rotate()
        .resize(size, size, { fit: "cover", position: "centre" })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();
      if (!best || out.length < best.length) best = out;
      if (out.length <= maxBytes) return out;
    }
  }
  return best;
}

function compressBufferWithPillow(inputBuffer, maxBytes) {
  const pyCode = `
import io, sys
from PIL import Image, ImageOps

max_bytes = int(sys.argv[1])
raw = sys.stdin.buffer.read()
img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw)))
if img.mode in ("RGBA", "LA", "P"):
    bg = Image.new("RGB", img.size, (255, 255, 255))
    img = img.convert("RGBA")
    bg.paste(img, mask=img.split()[-1])
    img = bg
else:
    img = img.convert("RGB")

w, h = img.size
side = min(w, h)
left = (w - side) // 2
top = (h - side) // 2
img = img.crop((left, top, left + side, top + side))

best = None
for dim in (200, 160, 128, 96, 80):
    resized = img.resize((dim, dim), Image.Resampling.LANCZOS)
    for q in (80, 70, 60, 50, 42, 34, 26):
        buf = io.BytesIO()
        resized.save(buf, format="JPEG", quality=q, optimize=True)
        data = buf.getvalue()
        if best is None or len(data) < len(best):
            best = data
        if len(data) <= max_bytes:
            sys.stdout.buffer.write(data)
            sys.exit(0)
if best:
    sys.stdout.buffer.write(best)
`;
  const res = spawnSync("python3", ["-c", pyCode, String(maxBytes)], {
    input: inputBuffer,
    maxBuffer: 20 * 1024 * 1024,
  });
  if (res.status !== 0 || !res.stdout || res.stdout.length === 0) {
    throw new Error(
      `Pillow compression failed: ${res.stderr?.toString("utf8") || "unknown error"}`,
    );
  }
  return res.stdout;
}

function compressBufferWithCli(engineName, inputBuffer, maxBytes) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bdgps-photo-"));
  const inPath = path.join(tmpDir, "in.img");
  const outPath = path.join(tmpDir, "out.jpg");
  try {
    fs.writeFileSync(inPath, inputBuffer);
    let best = null;
    for (const size of DIMENSION_STEPS) {
      for (const quality of QUALITY_STEPS) {
        if (engineName === "magick" || engineName === "convert") {
          const args = [
            inPath,
            "-auto-orient",
            "-background",
            "white",
            "-alpha",
            "remove",
            "-thumbnail",
            `${size}x${size}^`,
            "-gravity",
            "center",
            "-extent",
            `${size}x${size}`,
            "-strip",
            "-quality",
            String(quality),
            outPath,
          ];
          const res = spawnSync(engineName, args, { stdio: "ignore" });
          if (res.status !== 0 || !fs.existsSync(outPath)) continue;
        } else if (engineName === "ffmpeg") {
          const qscale = Math.max(
            2,
            Math.min(31, Math.round((100 - quality) / 3)),
          );
          const args = [
            "-y",
            "-loglevel",
            "error",
            "-i",
            inPath,
            "-vf",
            `crop='min(iw,ih)':'min(iw,ih)',scale=${size}:${size}`,
            "-q:v",
            String(qscale),
            outPath,
          ];
          const res = spawnSync("ffmpeg", args, { stdio: "ignore" });
          if (res.status !== 0 || !fs.existsSync(outPath)) continue;
        }
        const out = fs.readFileSync(outPath);
        if (!best || out.length < best.length) best = out;
        if (out.length <= maxBytes) return out;
      }
    }
    if (!best) throw new Error(`${engineName} could not compress image`);
    return best;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function compressBuffer(engine, inputBuffer, maxBytes) {
  if (engine.name === "sharp") {
    return compressBufferWithSharp(engine.sharp, inputBuffer, maxBytes);
  }
  if (engine.name === "pillow") {
    return compressBufferWithPillow(inputBuffer, maxBytes);
  }
  return compressBufferWithCli(engine.name, inputBuffer, maxBytes);
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

async function runFolderMode(engine, positional, maxBytes) {
  const inputDir = positional[0];
  if (!inputDir) {
    printHelp();
    process.exit(1);
  }
  const absIn = path.resolve(process.cwd(), inputDir);
  if (!fs.existsSync(absIn) || !fs.statSync(absIn).isDirectory()) {
    console.error(`Error: Input directory not found: ${absIn}`);
    process.exit(1);
  }
  const absOut = path.resolve(
    process.cwd(),
    positional[1] || `${absIn}-optimized`,
  );
  fs.mkdirSync(absOut, { recursive: true });

  const entries = fs.readdirSync(absIn);
  const files = entries.filter((f) =>
    IMAGE_EXTS.has(path.extname(f).toLowerCase()),
  );
  if (files.length === 0) {
    console.log(`No supported image files found in ${absIn}`);
    return;
  }

  let totalBefore = 0;
  let totalAfter = 0;
  let processed = 0;

  for (const filename of files) {
    const srcPath = path.join(absIn, filename);
    const raw = fs.readFileSync(srcPath);
    totalBefore += raw.length;
    const outName = `${path.parse(filename).name}.jpg`;
    const dstPath = path.join(absOut, outName);

    const compressed = await compressBuffer(engine, raw, maxBytes);
    fs.writeFileSync(dstPath, compressed);
    totalAfter += compressed.length;
    processed += 1;
    console.log(
      `  ✓ ${filename} (${formatKb(raw.length)}) -> ${outName} (${formatKb(compressed.length)})`,
    );
  }

  const saved = Math.max(0, totalBefore - totalAfter);
  console.log(
    `\nDone (${engine.name}): ${processed} photo(s) optimized into ${absOut}`,
  );
  console.log(
    `Total: ${formatKb(totalBefore)} -> ${formatKb(totalAfter)} (saved ${formatKb(saved)})`,
  );
}

async function runBackupMode(engine, positional, maxBytes) {
  const inputPath = positional[0];
  if (!inputPath) {
    console.error("Error: Provide a JSON backup path after --backup.");
    process.exit(1);
  }
  const absIn = path.resolve(process.cwd(), inputPath);
  if (!fs.existsSync(absIn)) {
    console.error(`Error: Backup file not found: ${absIn}`);
    process.exit(1);
  }
  const absOut = path.resolve(
    process.cwd(),
    positional[1] || absIn.replace(/\.json$/i, "") + "-photos-optimized.json",
  );

  const backup = JSON.parse(fs.readFileSync(absIn, "utf8"));
  const students = Array.isArray(backup.students) ? backup.students : [];
  let scanned = 0;
  let optimizedCount = 0;
  let totalBefore = 0;
  let totalAfter = 0;

  for (const student of students) {
    if (!student || typeof student.photoUrl !== "string") continue;
    const decoded = decodeDataUrl(student.photoUrl);
    if (!decoded) continue;
    scanned += 1;
    totalBefore += decoded.buffer.length;
    if (decoded.buffer.length <= maxBytes) {
      totalAfter += decoded.buffer.length;
      continue;
    }
    const shrunk = await compressBuffer(engine, decoded.buffer, maxBytes);
    student.photoUrl = encodeJpegDataUrl(shrunk);
    totalAfter += shrunk.length;
    optimizedCount += 1;
  }

  fs.writeFileSync(absOut, JSON.stringify(backup, null, 2), "utf8");
  console.log(
    `Done (${engine.name}): scanned ${scanned} photo(s), optimized ${optimizedCount} oversized photo(s).`,
  );
  console.log(
    `Photo payload: ${formatKb(totalBefore)} -> ${formatKb(totalAfter)} (saved ${formatKb(Math.max(0, totalBefore - totalAfter))})`,
  );
  console.log(`Output written to: ${absOut}`);
}

async function runSupabaseMode(engine, dryRun, maxBytes) {
  const env = loadEnvLocal();
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    console.error(
      "Error: --supabase mode requires SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in .env.local or environment.",
    );
    process.exit(1);
  }

  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  };

  const listUrl = `${supabaseUrl.replace(/\/$/, "")}/rest/v1/students?select=id,school_id,name,photo_url&photo_url=not.is.null`;
  const resp = await fetch(listUrl, { headers });
  if (!resp.ok) {
    console.error(
      `Failed to fetch students from Supabase (${resp.status}): ${await resp.text()}`,
    );
    process.exit(1);
  }
  const rows = await resp.json();
  let oversized = 0;
  let updated = 0;
  let totalBefore = 0;
  let totalAfter = 0;

  for (const row of rows) {
    const decoded = decodeDataUrl(row.photo_url);
    if (!decoded) continue;
    totalBefore += decoded.buffer.length;
    if (decoded.buffer.length <= maxBytes) {
      totalAfter += decoded.buffer.length;
      continue;
    }
    oversized += 1;
    if (dryRun) {
      totalAfter += decoded.buffer.length;
      console.log(
        `  [DRY-RUN] [${row.school_id}] ${row.name} (${row.id}): ${formatKb(decoded.buffer.length)} > ${formatKb(maxBytes)}`,
      );
      continue;
    }
    const shrunk = await compressBuffer(engine, decoded.buffer, maxBytes);
    const nextDataUrl = encodeJpegDataUrl(shrunk);
    const patchUrl = `${supabaseUrl.replace(/\/$/, "")}/rest/v1/students?id=eq.${encodeURIComponent(row.id)}`;
    const patchResp = await fetch(patchUrl, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ photo_url: nextDataUrl }),
    });
    if (!patchResp.ok) {
      console.error(
        `  ✗ Failed to update ${row.id} (${patchResp.status}): ${await patchResp.text()}`,
      );
      totalAfter += decoded.buffer.length;
      continue;
    }
    updated += 1;
    totalAfter += shrunk.length;
    console.log(
      `  ✓ [${row.school_id}] ${row.name}: ${formatKb(decoded.buffer.length)} -> ${formatKb(shrunk.length)}`,
    );
  }

  console.log(
    `\nSupabase audit complete: ${rows.length} student photo(s) checked, ${oversized} exceeded ${formatKb(maxBytes)}.`,
  );
  if (!dryRun) {
    console.log(
      `Updated ${updated} row(s). Total size: ${formatKb(totalBefore)} -> ${formatKb(totalAfter)} (saved ${formatKb(Math.max(0, totalBefore - totalAfter))}).`,
    );
  }
}

async function main() {
  const opts = parseArgs(process.argv);
  const engine = await detectEngine();
  if (!engine) {
    console.error(
      "Error: No image processing engine found. Install one of:\n" +
        "  - Termux: pkg install python-pillow   (or pkg install imagemagick / ffmpeg)\n" +
        "  - Node:   npm i -D sharp",
    );
    process.exit(1);
  }

  if (opts.mode === "folder") {
    await runFolderMode(engine, opts.positional, opts.maxBytes);
  } else if (opts.mode === "backup") {
    await runBackupMode(engine, opts.positional, opts.maxBytes);
  } else if (opts.mode === "supabase") {
    await runSupabaseMode(engine, opts.dryRun, opts.maxBytes);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
