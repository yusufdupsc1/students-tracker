import { validateLogoDataUrl } from "./sanitization";

const TARGET_SIZE_PX = 200;
const JPEG_QUALITY = 0.8;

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

/**
 * Reads an uploaded or camera-captured image File, center-crops to a square portrait,
 * compresses to JPEG (~8-15 KB), and returns a validated CSP-safe DataURL.
 */
export async function compressStudentPhoto(file: File): Promise<string> {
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

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("ছবিটি লোড করা যায়নি।"));
    image.src = rawDataUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = TARGET_SIZE_PX;
  canvas.height = TARGET_SIZE_PX;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("ছবি প্রসেস করতে সমস্যা হয়েছে।");
  }

  // Center-crop to square portrait
  const minSide = Math.min(img.width, img.height);
  const sx = Math.max(0, (img.width - minSide) / 2);
  const sy = Math.max(0, (img.height - minSide) / 2);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, TARGET_SIZE_PX, TARGET_SIZE_PX);
  ctx.drawImage(
    img,
    sx,
    sy,
    minSide,
    minSide,
    0,
    0,
    TARGET_SIZE_PX,
    TARGET_SIZE_PX,
  );

  const compressed = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  const validated = sanitizeStudentPhotoUrl(compressed);
  if (!validated) {
    throw new Error("ছবির আকার সীমা অতিক্রম করেছে। অন্য একটি ছবি দিন।");
  }
  return validated;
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

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("ছবিটি লোড করা যায়নি।"));
    image.src = rawDataUrl;
  });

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
