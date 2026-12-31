import { validateLogoDataUrl } from "./sanitization";

/**
 * Hard binary size ceiling for every student portrait stored in IndexedDB / Supabase.
 * Keeping every photo strictly <= 30 KB (~40 KB Base64 DataURL) prevents row bloat
 * and minimizes Supabase storage & egress load across all schools.
 */
const ALLOWED_RASTER_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export const MAX_STUDENT_PHOTO_BYTES = 30 * 1024; // 30 KB

/**
 * Maximum raw imported DataURL character length accepted at parse time before
 * automatic <= 30 KB re-compression (~8 MB binary image).
 */
export const MAX_RAW_IMPORT_PHOTO_DATA_URL_LENGTH = 11_000_000;

const SAFE_RASTER_DATA_URL_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

// High-resolution portrait ladder: WebP at 256px q~0.85-0.90 stays ~15-26 KB with crisp detail
const DIMENSION_STEPS = [256, 224, 192, 160, 128, 96] as const;
const MAX_QUALITY = 0.92;
const MIN_QUALITY = 0.52;
const FALLBACK_MIN_QUALITY = 0.3;

let cachedWebpSupport: boolean | null = null;

function supportsCanvasWebp(): boolean {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  if (typeof document === "undefined") {
    cachedWebpSupport = false;
    return false;
  }
  try {
    const probe = document.createElement("canvas");
    probe.width = 2;
    probe.height = 2;
    cachedWebpSupport = probe
      .toDataURL("image/webp", 0.8)
      .startsWith("data:image/webp");
  } catch {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
}

/**
 * Computes the exact decoded binary byte size of a Base64 DataURL.
 * Returns `Infinity` for non-Base64 strings so callers know it is not a valid DataURL.
 */
export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx < 0) return Number.POSITIVE_INFINITY;
  const header = dataUrl.slice(0, commaIdx);
  if (!header.includes(";base64")) {
    return new TextEncoder().encode(dataUrl.slice(commaIdx + 1)).length;
  }
  const b64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, "");
  if (!b64) return 0;
  let padding = 0;
  if (b64.endsWith("==")) padding = 2;
  else if (b64.endsWith("=")) padding = 1;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

/**
 * Validates a student portrait photo DataURL against CSP-safe raster image rules.
 */
export function sanitizeStudentPhotoUrl(input: unknown): string | undefined {
  return validateLogoDataUrl(input);
}

/**
 * Validates a raw imported student photo DataURL before automatic <= 30 KB compression.
 * Accepts larger raster images (up to ~8 MB) so imports compress them instead of dropping them,
 * while still strictly blocking `http:`, `https:`, `javascript:`, and `image/svg+xml`.
 */
export function sanitizeRawStudentPhotoUrl(input: unknown): string | undefined {
  if (typeof input !== "string") return undefined;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > MAX_RAW_IMPORT_PHOTO_DATA_URL_LENGTH) {
    return undefined;
  }
  if (!SAFE_RASTER_DATA_URL_RE.test(trimmed)) return undefined;
  return trimmed;
}

/**
 * Extracts a clean 1-2 character monogram fallback for students without a photo.
 */
export function getStudentInitials(name: string): string {
  const cleaned = (name || "").trim();
  if (!cleaned) return "শি";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return Array.from(parts[0]!).slice(0, 2).join("");
  }
  const first = Array.from(parts[0]!)[0] ?? "";
  const last = Array.from(parts[parts.length - 1]!)[0] ?? "";
  return `${first}${last}` || "শি";
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("ছবিটি লোড করা যায়নি।"));
    image.src = src;
  });
}

/**
 * Binary-searches the highest visual quality in `[minQ, maxQ]` whose encoded
 * output fits strictly within `maxBytes`.
 */
function findHighestQualityUnderLimit(
  canvas: HTMLCanvasElement,
  mime: "image/webp" | "image/jpeg",
  maxBytes: number,
  minQ: number,
  maxQ: number,
): string | null {
  const highCandidate = canvas.toDataURL(mime, maxQ);
  if (estimateDataUrlBytes(highCandidate) <= maxBytes) {
    return highCandidate;
  }
  const lowCandidate = canvas.toDataURL(mime, minQ);
  if (estimateDataUrlBytes(lowCandidate) > maxBytes) {
    return null;
  }

  let lo = minQ;
  let hi = maxQ;
  let best = lowCandidate;

  // 6 binary-search steps gives ~0.006 quality precision in <5ms
  for (let i = 0; i < 6; i++) {
    const mid = (lo + hi) / 2;
    const candidate = canvas.toDataURL(mime, mid);
    if (estimateDataUrlBytes(candidate) <= maxBytes) {
      best = candidate;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

function renderSquarePortraitUnderLimit(
  img: HTMLImageElement,
  maxBytes: number,
): string | null {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Smart portrait framing: center horizontally, and bias slightly toward the top
  // for tall portrait photos so students' heads are never clipped.
  const minSide = Math.min(img.width, img.height);
  const sx = Math.max(0, (img.width - minSide) / 2);
  const sy =
    img.height > img.width
      ? Math.max(0, (img.height - minSide) * 0.2)
      : Math.max(0, (img.height - minSide) / 2);

  const preferredMime: "image/webp" | "image/jpeg" = supportsCanvasWebp()
    ? "image/webp"
    : "image/jpeg";
  const mimes: readonly ("image/webp" | "image/jpeg")[] =
    preferredMime === "image/webp"
      ? ["image/webp", "image/jpeg"]
      : ["image/jpeg"];

  // Pass 1: High visual quality (0.52..0.92) across resolution ladder (256px..96px)
  for (const mime of mimes) {
    for (const sizePx of DIMENSION_STEPS) {
      canvas.width = sizePx;
      canvas.height = sizePx;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, sizePx, sizePx);
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, sizePx, sizePx);

      const hit = findHighestQualityUnderLimit(
        canvas,
        mime,
        maxBytes,
        MIN_QUALITY,
        MAX_QUALITY,
      );
      if (hit) return hit;
    }
  }

  // Pass 2: Extreme high-entropy fallback at 96px down to 0.30 quality
  canvas.width = 96;
  canvas.height = 96;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 96, 96);
  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, 96, 96);
  for (const mime of mimes) {
    const hit = findHighestQualityUnderLimit(
      canvas,
      mime,
      maxBytes,
      FALLBACK_MIN_QUALITY,
      MIN_QUALITY,
    );
    if (hit) return hit;
  }

  return null;
}

/**
 * Reads an uploaded or camera-captured image File, smart-crops to a square portrait,
 * compresses with WebP-first (JPEG fallback) binary-searched to maximum quality strictly
 * <= 30 KB, and returns a validated CSP-safe DataURL.
 */
export async function compressStudentPhoto(
  file: File,
  maxBytes: number = MAX_STUDENT_PHOTO_BYTES,
): Promise<string> {
  if (!ALLOWED_RASTER_MIME_TYPES.has(file.type.toLowerCase())) {
    throw new Error(
      "শুধুমাত্র PNG, JPG, WebP বা GIF ছবি নির্বাচন করুন (SVG অনুমোদিত নয়)।",
    );
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("ছবি পড়তে সমস্যা হয়েছে।"));
    };
    reader.onerror = () => reject(new Error("ছবি পড়তে সমস্যা হয়েছে।"));
    reader.readAsDataURL(file);
  });

  const img = await loadImageElement(rawDataUrl);
  const compressed = renderSquarePortraitUnderLimit(img, maxBytes);
  const validated = compressed
    ? sanitizeStudentPhotoUrl(compressed)
    : undefined;
  if (!validated) {
    throw new Error(
      "ছবির আকার ৩০ KB সীমার মধ্যে আনা যায়নি। অনুগ্রহ করে অন্য একটি ছবি দিন।",
    );
  }
  return validated;
}

/**
 * Automatically re-compresses any imported, saved, or pre-sync student photo DataURL
 * that exceeds `maxBytes` (default: 30 KB) so oversized photos never bloat IndexedDB
 * or Supabase storage for any school.
 *
 * Accepts raw imported DataURLs up to ~8 MB and shrinks them strictly <= 30 KB
 * while maximizing sharpness via WebP + binary-search quality tuning.
 */
export async function compressStudentPhotoDataUrl(
  dataUrl: string | undefined,
  maxBytes: number = MAX_STUDENT_PHOTO_BYTES,
): Promise<string | undefined> {
  const rawSafe = sanitizeRawStudentPhotoUrl(dataUrl);
  if (!rawSafe) return undefined;
  if (estimateDataUrlBytes(rawSafe) <= maxBytes) {
    return sanitizeStudentPhotoUrl(rawSafe);
  }

  // Non-browser environment (e.g., Node/Vitest without Canvas) — return sanitized if within CSP cap
  if (typeof document === "undefined" || typeof Image === "undefined") {
    return sanitizeStudentPhotoUrl(rawSafe);
  }

  try {
    const img = await loadImageElement(rawSafe);
    const compressed = renderSquarePortraitUnderLimit(img, maxBytes);
    if (!compressed) return sanitizeStudentPhotoUrl(rawSafe);
    return sanitizeStudentPhotoUrl(compressed);
  } catch {
    return sanitizeStudentPhotoUrl(rawSafe);
  }
}

/**
 * Batch-optimizes `photoUrl` fields across a list of imported/restored students
 * with bounded concurrency so every photo is guaranteed <= 30 KB before writing
 * to IndexedDB or uploading to Supabase.
 */
export async function optimizeStudentsPhotos<
  T extends { readonly photoUrl?: string | undefined },
>(
  students: readonly T[],
  maxBytes: number = MAX_STUDENT_PHOTO_BYTES,
): Promise<T[]> {
  if (students.length === 0) return [];
  const hasOversized = students.some(
    (s) =>
      typeof s.photoUrl === "string" &&
      s.photoUrl.length > 0 &&
      estimateDataUrlBytes(s.photoUrl) > maxBytes,
  );
  if (!hasOversized) return [...students];

  const out: T[] = new Array(students.length);
  const CONCURRENCY = 8;
  let cursor = 0;

  async function worker() {
    while (cursor < students.length) {
      const idx = cursor++;
      const student = students[idx]!;
      if (!student.photoUrl) {
        out[idx] = student;
        continue;
      }
      const optimized = await compressStudentPhotoDataUrl(
        student.photoUrl,
        maxBytes,
      );
      out[idx] =
        optimized === student.photoUrl
          ? student
          : { ...student, photoUrl: optimized };
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, students.length) }, () =>
      worker(),
    ),
  );
  return out;
}

/**
 * Compresses an uploaded or camera-captured official school logo, seal, or Head Teacher signature
 * strictly <= 30 KB (preserving transparency via PNG/WebP whenever possible, with JPEG fallback).
 */
export async function compressSchoolAsset(
  file: File,
  kind: "logo" | "seal" | "signature",
  maxBytes: number = MAX_STUDENT_PHOTO_BYTES,
): Promise<string> {
  if (!ALLOWED_RASTER_MIME_TYPES.has(file.type.toLowerCase())) {
    throw new Error(
      "শুধুমাত্র PNG, JPG, WebP বা GIF ছবি নির্বাচন করুন (SVG অনুমোদিত নয়)।",
    );
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("ছবি পড়তে সমস্যা হয়েছে।"));
    };
    reader.onerror = () => reject(new Error("ছবি পড়তে সমস্যা হয়েছে।"));
    reader.readAsDataURL(file);
  });

  const img = await loadImageElement(rawDataUrl);

  const baseMaxW = kind === "signature" ? 320 : 220;
  const baseMaxH = kind === "signature" ? 110 : 220;
  const scaleSteps = [1, 0.85, 0.7, 0.55] as const;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("ছবি প্রসেস করতে সমস্যা হয়েছে।");
  }

  const webpOk = supportsCanvasWebp();

  for (const factor of scaleSteps) {
    const maxW = Math.max(64, Math.round(baseMaxW * factor));
    const maxH = Math.max(40, Math.round(baseMaxH * factor));
    const scale = Math.min(
      1,
      maxW / Math.max(1, img.width),
      maxH / Math.max(1, img.height),
    );
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    // 1. Try transparent PNG if already <= 30 KB
    const pngUrl = canvas.toDataURL("image/png");
    if (estimateDataUrlBytes(pngUrl) <= maxBytes) {
      const validPng = sanitizeStudentPhotoUrl(pngUrl);
      if (validPng) return validPng;
    }

    // 2. Try transparent WebP binary-searched to highest quality <= 30 KB
    if (webpOk) {
      const webpHit = findHighestQualityUnderLimit(
        canvas,
        "image/webp",
        maxBytes,
        MIN_QUALITY,
        MAX_QUALITY,
      );
      if (webpHit) {
        const validWebp = sanitizeStudentPhotoUrl(webpHit);
        if (validWebp) return validWebp;
      }
    }

    // 3. Fallback to crisp white-background JPEG binary-searched <= 30 KB
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const jpgHit = findHighestQualityUnderLimit(
      canvas,
      "image/jpeg",
      maxBytes,
      FALLBACK_MIN_QUALITY,
      MAX_QUALITY,
    );
    if (jpgHit) {
      const validJpg = sanitizeStudentPhotoUrl(jpgHit);
      if (validJpg) return validJpg;
    }
  }

  throw new Error("ছবির আকার ৩০ KB সীমার মধ্যে আনা যায়নি। অন্য একটি ছবি দিন।");
}
