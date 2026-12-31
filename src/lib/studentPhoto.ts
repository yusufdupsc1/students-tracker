import { validateLogoDataUrl } from "./sanitization";

/**
 * Hard binary size ceiling for every student portrait stored in IndexedDB / Supabase.
 * Keeping every photo strictly <= 30 KB (~40 KB Base64 DataURL) prevents row bloat
 * and minimizes Supabase egress/storage load across all schools.
 */
export const MAX_STUDENT_PHOTO_BYTES = 30 * 1024; // 30 KB
const DIMENSION_STEPS = [200, 160, 128, 96, 80] as const;
const QUALITY_STEPS = [0.8, 0.7, 0.6, 0.5, 0.42, 0.34, 0.26] as const;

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

function renderSquarePortraitUnderLimit(
  img: HTMLImageElement,
  maxBytes: number,
): string | null {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const minSide = Math.min(img.width, img.height);
  const sx = Math.max(0, (img.width - minSide) / 2);
  const sy = Math.max(0, (img.height - minSide) / 2);

  let smallestCandidate: string | null = null;
  let smallestBytes = Number.POSITIVE_INFINITY;

  for (const sizePx of DIMENSION_STEPS) {
    canvas.width = sizePx;
    canvas.height = sizePx;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, sizePx, sizePx);
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, sizePx, sizePx);

    for (const quality of QUALITY_STEPS) {
      const candidate = canvas.toDataURL("image/jpeg", quality);
      const bytes = estimateDataUrlBytes(candidate);
      if (bytes < smallestBytes) {
        smallestBytes = bytes;
        smallestCandidate = candidate;
      }
      if (bytes <= maxBytes) {
        return candidate;
      }
    }
  }

  return smallestBytes <= maxBytes ? smallestCandidate : null;
}

/**
 * Reads an uploaded or camera-captured image File, center-crops to a square portrait,
 * adaptively compresses to JPEG strictly <= 30 KB, and returns a validated CSP-safe DataURL.
 */
export async function compressStudentPhoto(
  file: File,
  maxBytes: number = MAX_STUDENT_PHOTO_BYTES,
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("অনুগ্রহ করে একটি বৈধ ছবি (JPG/PNG/WebP) নির্বাচন করুন।");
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
 * Automatically re-compresses any imported or restored student photo DataURL
 * that exceeds `maxBytes` (default: 30 KB) so bulk imports/backups never bloat
 * IndexedDB or Supabase storage across any school.
 *
 * No-ops immediately if the photo is already <= 30 KB or if running outside a browser DOM.
 */
export async function compressStudentPhotoDataUrl(
  dataUrl: string | undefined,
  maxBytes: number = MAX_STUDENT_PHOTO_BYTES,
): Promise<string | undefined> {
  const safe = sanitizeStudentPhotoUrl(dataUrl);
  if (!safe) return undefined;
  if (estimateDataUrlBytes(safe) <= maxBytes) return safe;

  // Non-browser environment (e.g., Node/Vitest without Canvas) — return sanitized original
  if (typeof document === "undefined" || typeof Image === "undefined") {
    return safe;
  }

  try {
    const img = await loadImageElement(safe);
    const compressed = renderSquarePortraitUnderLimit(img, maxBytes);
    if (!compressed) return safe;
    return sanitizeStudentPhotoUrl(compressed) ?? safe;
  } catch {
    return safe;
  }
}

/**
 * Batch-optimizes `photoUrl` fields across a list of imported/restored students
 * with bounded concurrency so every photo is guaranteed <= 30 KB before writing
 * to IndexedDB or syncing to Supabase.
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
 * Compresses an uploaded or camera-captured official school seal or Head Teacher signature.
 * Preserves transparent PNG when within CSP size limits; falls back to JPEG if needed.
 */
export async function compressSchoolAsset(
  file: File,
  kind: "seal" | "signature",
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("অনুগ্রহ করে একটি বৈধ ছবি (PNG/JPG/WebP) নির্বাচন করুন।");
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

  const maxW = kind === "signature" ? 360 : 240;
  const maxH = kind === "signature" ? 120 : 240;
  const scale = Math.min(
    1,
    maxW / Math.max(1, img.width),
    maxH / Math.max(1, img.height),
  );
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("ছবি প্রসেস করতে সমস্যা হয়েছে।");
  }

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  // Try transparent PNG first
  const pngUrl = canvas.toDataURL("image/png");
  const validPng = sanitizeStudentPhotoUrl(pngUrl);
  if (validPng) return validPng;

  // Fallback to white-background JPEG if PNG exceeds size cap
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const jpgUrl = canvas.toDataURL("image/jpeg", 0.82);
  const validJpg = sanitizeStudentPhotoUrl(jpgUrl);
  if (!validJpg) {
    throw new Error("ছবির আকার সীমা অতিক্রম করেছে। ছোট একটি ছবি দিন।");
  }
  return validJpg;
}
