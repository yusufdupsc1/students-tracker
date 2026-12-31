#!/usr/bin/env node
/**
 * High-Quality Student Photo Optimizer (<= 30 KB) — Minimizes Supabase load across ALL schools.
 *
 * Uses WebP-first (with automatic JPEG fallback) + binary-search quality tuning at up to 256x256
 * so student portraits stay crisp and clear while strictly staying <= 30 KB.
 *
 * Usage (Termux / Linux / macOS):
 *   1. Audit oversized photos currently stored in Supabase across ALL schools:
 *      npm run photos:audit-supabase
 *
 *   2. Fix & compress all oversized photos already in Supabase (ALL schools):
 *      npm run photos:fix-supabase
 *      (Reuses $HOME/.supabase_token or SUPABASE_ACCESS_TOKEN automatically — same as db:summary!)
 *
 *   3. Optimize a folder of student photos before upload:
 *      npm run photos:optimize -- <input-dir> [output-dir] [--max-kb=30]
 *
 *   4. Optimize embedded student photos inside a JSON backup file:
 *      npm run photos:optimize -- --backup <input.json> [output.json] [--max-kb=30]
 *
 * Supported image engines (auto-detected):
 *   - sharp (npm package, if installed)
 *   - python3 + Pillow (PIL) — recommended in Termux (`pkg install python-pillow`)
 *   - ImageMagick (`magick` / `convert`)
 *   - ffmpeg
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const DEFAULT_MAX_KB = 30;
const DEFAULT_PROJECT_REF = "ubxkjajsqdsghiwleziz";
const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".bmp"]);
const DIMENSION_STEPS = [256, 224, 192, 160, 128, 96];

function printHelp() {
  console.log(`
Student Photo Optimizer (<= ${DEFAULT_MAX_KB} KB cap, WebP-first high quality)

Termux / Supabase Commands (ALL schools):
  npm run photos:audit-supabase              Dry-run audit of all Supabase student photos
  npm run photos:fix-supabase                Compress all > 30 KB photos in Supabase in place

Local Folder & Backup Commands:
  npm run photos:optimize -- <input-dir> [output-dir] [--max-kb=30]
  npm run photos:optimize -- --backup <backup.json> [output.json] [--max-kb=30]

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
  if (fs.existsSync(envPath)) {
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
  }
  if (!env.SUPABASE_ACCESS_TOKEN) {
    const tokenPath = path.join(os.homedir(), ".supabase_token");
    if (fs.existsSync(tokenPath)) {
      env.SUPABASE_ACCESS_TOKEN = fs.readFileSync(tokenPath, "utf8").trim();
    }
  }
  return env;
}

function decodeDataUrl(dataUrl) {
  if (typeof dataUrl !== "string") return null;
  const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,(.+)$/i.exec(
    dataUrl.trim(),
  );
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], "base64");
  return { mime, buffer };
}

function encodeDataUrl(buffer, mime) {
  return `data:${mime};base64,${buffer.toString("base64")}`;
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

async function binarySearchSharp(
  sharp,
  inputBuffer,
  size,
  format,
  maxBytes,
  minQ,
  maxQ,
) {
  const encode = (q) => {
    const pipeline = sharp(inputBuffer)
      .rotate()
      .resize(size, size, { fit: "cover", position: "attention" })
      .flatten({ background: "#ffffff" });
    return format === "webp"
      ? pipeline.webp({ quality: q, effort: 5 }).toBuffer()
      : pipeline.jpeg({ quality: q, mozjpeg: true }).toBuffer();
  };

  const hiBuf = await encode(maxQ);
  if (hiBuf.length <= maxBytes) return hiBuf;
  const loBuf = await encode(minQ);
  if (loBuf.length > maxBytes) return null;

  let lo = minQ;
  let hi = maxQ;
  let best = loBuf;
  for (let i = 0; i < 6; i++) {
    const mid = Math.round((lo + hi) / 2);
    if (mid === lo || mid === hi) break;
    const buf = await encode(mid);
    if (buf.length <= maxBytes) {
      best = buf;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

async function compressBufferWithSharp(sharp, inputBuffer, maxBytes) {
  for (const format of ["webp", "jpeg"]) {
    const mime = format === "webp" ? "image/webp" : "image/jpeg";
    for (const size of DIMENSION_STEPS) {
      const buf = await binarySearchSharp(
        sharp,
        inputBuffer,
        size,
        format,
        maxBytes,
        52,
        92,
      );
      if (buf)
        return { buffer: buf, mime, ext: format === "webp" ? ".webp" : ".jpg" };
    }
  }
  const fallback = await binarySearchSharp(
    sharp,
    inputBuffer,
    96,
    "jpeg",
    maxBytes,
    28,
    52,
  );
  if (!fallback)
    throw new Error("Could not compress image under limit with sharp");
  return { buffer: fallback, mime: "image/jpeg", ext: ".jpg" };
}

function compressBufferWithPillow(inputBuffer, maxBytes) {
  const pyCode = `
import io, sys
from PIL import Image, ImageOps, features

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
top = int((h - side) * 0.2) if h > w else (h - side) // 2
img = img.crop((left, top, left + side, top + side))

formats = []
if features.check("webp"):
    formats.append(("WEBP", b"WEBP"))
formats.append(("JPEG", b"JPEG"))

def encode(resized, fmt, q):
    buf = io.BytesIO()
    if fmt == "WEBP":
        resized.save(buf, format="WEBP", quality=q, method=5)
    else:
        resized.save(buf, format="JPEG", quality=q, optimize=True)
    return buf.getvalue()

def bsearch(resized, fmt, lo_q, hi_q):
    hi_b = encode(resized, fmt, hi_q)
    if len(hi_b) <= max_bytes:
        return hi_b
    lo_b = encode(resized, fmt, lo_q)
    if len(lo_b) > max_bytes:
        return None
    best = lo_b
    lo, hi = lo_q, hi_q
    for _ in range(6):
        mid = (lo + hi) // 2
        if mid == lo or mid == hi:
            break
        cand = encode(resized, fmt, mid)
        if len(cand) <= max_bytes:
            best = cand
            lo = mid
        else:
            hi = mid
    return best

for fmt, tag in formats:
    for dim in (256, 224, 192, 160, 128, 96):
        resized = img.resize((dim, dim), Image.Resampling.LANCZOS)
        hit = bsearch(resized, fmt, 52, 92)
        if hit is not None:
            sys.stdout.buffer.write(tag + b":" + hit)
            sys.exit(0)

resized = img.resize((96, 96), Image.Resampling.LANCZOS)
hit = bsearch(resized, "JPEG", 28, 52)
if hit is not None:
    sys.stdout.buffer.write(b"JPEG:" + hit)
    sys.exit(0)
sys.exit(2)
`;
  const res = spawnSync("python3", ["-c", pyCode, String(maxBytes)], {
    input: inputBuffer,
    maxBuffer: 25 * 1024 * 1024,
  });
  if (res.status !== 0 || !res.stdout || res.stdout.length < 6) {
    throw new Error(
      `Pillow compression failed: ${res.stderr?.toString("utf8") || "unknown error"}`,
    );
  }
  const tag = res.stdout.subarray(0, 5).toString("ascii");
  const buffer = res.stdout.subarray(5);
  if (tag === "WEBP:") {
    return { buffer, mime: "image/webp", ext: ".webp" };
  }
  return { buffer, mime: "image/jpeg", ext: ".jpg" };
}

function compressBufferWithCli(engineName, inputBuffer, maxBytes) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bdgps-photo-"));
  const inPath = path.join(tmpDir, "in.img");
  try {
    fs.writeFileSync(inPath, inputBuffer);
    const qualities = [90, 82, 74, 66, 58, 50, 42, 34];
    const formats =
      engineName === "magick" || engineName === "convert"
        ? [
            { ext: ".webp", mime: "image/webp" },
            { ext: ".jpg", mime: "image/jpeg" },
          ]
        : [{ ext: ".jpg", mime: "image/jpeg" }];

    for (const fmt of formats) {
      const outPath = path.join(tmpDir, `out${fmt.ext}`);
      for (const size of DIMENSION_STEPS) {
        for (const quality of qualities) {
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
          if (out.length <= maxBytes) {
            return { buffer: out, mime: fmt.mime, ext: fmt.ext };
          }
        }
      }
    }
    throw new Error(`${engineName} could not compress image under limit`);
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

function sqlLiteral(str) {
  return `'${String(str).replace(/'/g, "''")}'`;
}

async function runManagementSql(projectRef, accessToken, query) {
  const url = `https://api.supabase.com/v1/projects/${projectRef}/database/query`;
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query }),
  });
  if (!resp.ok) {
    throw new Error(
      `Supabase Management API error (${resp.status}): ${await resp.text()}`,
    );
  }
  return resp.json();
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
    const { buffer: compressed, ext } = await compressBuffer(
      engine,
      raw,
      maxBytes,
    );
    const outName = `${path.parse(filename).name}${ext}`;
    const dstPath = path.join(absOut, outName);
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
    const { buffer: shrunk, mime } = await compressBuffer(
      engine,
      decoded.buffer,
      maxBytes,
    );
    student.photoUrl = encodeDataUrl(shrunk, mime);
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
  const accessToken = env.SUPABASE_ACCESS_TOKEN;
  const projectRef = env.SUPABASE_PROJECT_REF || DEFAULT_PROJECT_REF;
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

  const useManagementApi = Boolean(accessToken);
  const useServiceRole =
    !useManagementApi && Boolean(supabaseUrl && serviceKey);

  if (!useManagementApi && !useServiceRole) {
    console.error(
      "Error: Supabase auth not found.\n" +
        "Set SUPABASE_ACCESS_TOKEN (or save it in ~/.supabase_token — same as npm run db:summary),\n" +
        "OR set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in .env.local.",
    );
    process.exit(1);
  }

  console.log(
    `Connecting to Supabase via ${useManagementApi ? `Management API (project: ${projectRef})` : "PostgREST Service Role"} | Engine: ${engine.name} | Cap: ${formatKb(maxBytes)}`,
  );

  let rows = [];
  if (useManagementApi) {
    rows = await runManagementSql(
      projectRef,
      accessToken,
      `SELECT id, school_id, name, photo_url FROM public.students WHERE photo_url IS NOT NULL AND photo_url <> '' AND deleted_at IS NULL ORDER BY school_id, id;`,
    );
  } else {
    const headers = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    };
    const listUrl = `${supabaseUrl.replace(/\/$/, "")}/rest/v1/students?select=id,school_id,name,photo_url&photo_url=not.is.null&deleted_at=is.null`;
    const resp = await fetch(listUrl, { headers });
    if (!resp.ok) {
      throw new Error(
        `Failed to fetch students from Supabase (${resp.status}): ${await resp.text()}`,
      );
    }
    rows = await resp.json();
  }

  const perSchool = new Map();
  let oversized = 0;
  let updated = 0;
  let totalBefore = 0;
  let totalAfter = 0;

  for (const row of rows) {
    const decoded = decodeDataUrl(row.photo_url);
    if (!decoded) continue;
    const schoolStats = perSchool.get(row.school_id) || {
      total: 0,
      oversized: 0,
      before: 0,
      after: 0,
    };
    schoolStats.total += 1;
    schoolStats.before += decoded.buffer.length;
    totalBefore += decoded.buffer.length;

    if (decoded.buffer.length <= maxBytes) {
      schoolStats.after += decoded.buffer.length;
      totalAfter += decoded.buffer.length;
      perSchool.set(row.school_id, schoolStats);
      continue;
    }

    oversized += 1;
    schoolStats.oversized += 1;

    if (dryRun) {
      schoolStats.after += decoded.buffer.length;
      totalAfter += decoded.buffer.length;
      perSchool.set(row.school_id, schoolStats);
      console.log(
        `  [DRY-RUN] [${row.school_id}] ${row.name} (${row.id}): ${formatKb(decoded.buffer.length)} > ${formatKb(maxBytes)}`,
      );
      continue;
    }

    const { buffer: shrunk, mime } = await compressBuffer(
      engine,
      decoded.buffer,
      maxBytes,
    );
    const nextDataUrl = encodeDataUrl(shrunk, mime);

    if (useManagementApi) {
      await runManagementSql(
        projectRef,
        accessToken,
        `UPDATE public.students SET photo_url = ${sqlLiteral(nextDataUrl)}, updated_at = NOW() WHERE id = ${sqlLiteral(row.id)} AND school_id = ${sqlLiteral(row.school_id)};`,
      );
    } else {
      const patchUrl = `${supabaseUrl.replace(/\/$/, "")}/rest/v1/students?id=eq.${encodeURIComponent(row.id)}`;
      const patchResp = await fetch(patchUrl, {
        method: "PATCH",
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ photo_url: nextDataUrl }),
      });
      if (!patchResp.ok) {
        console.error(
          `  ✗ Failed to update ${row.id} (${patchResp.status}): ${await patchResp.text()}`,
        );
        schoolStats.after += decoded.buffer.length;
        totalAfter += decoded.buffer.length;
        perSchool.set(row.school_id, schoolStats);
        continue;
      }
    }

    updated += 1;
    schoolStats.after += shrunk.length;
    totalAfter += shrunk.length;
    perSchool.set(row.school_id, schoolStats);
    console.log(
      `  ✓ [${row.school_id}] ${row.name}: ${formatKb(decoded.buffer.length)} -> ${formatKb(shrunk.length)} (${mime.replace("image/", "").toUpperCase()})`,
    );
  }

  console.log("\n--- PER-SCHOOL PHOTO SUMMARY ---");
  if (perSchool.size === 0) {
    console.log("  No student photos stored in Supabase yet.");
  } else {
    for (const [sid, st] of perSchool.entries()) {
      console.log(
        `  • [${sid}] Photos: ${st.total} | >${formatKb(maxBytes)}: ${st.oversized} | Size: ${formatKb(st.before)} -> ${formatKb(st.after)}`,
      );
    }
  }
  console.log(
    `\nSupabase audit complete: ${rows.length} student photo(s) checked across ${perSchool.size} school(s), ${oversized} exceeded ${formatKb(maxBytes)}.`,
  );
  if (!dryRun && updated > 0) {
    console.log(
      `Updated ${updated} row(s). Total saved: ${formatKb(Math.max(0, totalBefore - totalAfter))}.`,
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
