import { describe, expect, it } from "vitest";
import {
  compressSchoolAsset,
  compressStudentPhoto,
  compressStudentPhotoDataUrl,
  estimateDataUrlBytes,
  getStudentInitials,
  MAX_STUDENT_PHOTO_BYTES,
  optimizeStudentsPhotos,
  sanitizeStudentPhotoUrl,
} from "./studentPhoto";

describe("studentPhoto helpers", () => {
  const tinyPng =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

  it("extracts Bengali and English initials cleanly", () => {
    expect(getStudentInitials("আরিফ হাসান")).toBe("আহ");
    expect(getStudentInitials("মেঘনা")).toBe("মে");
    expect(getStudentInitials("Rahim Uddin")).toBe("RU");
    expect(getStudentInitials("")).toBe("শি");
  });

  it("allows valid raster data URLs and rejects unsafe URLs", () => {
    expect(sanitizeStudentPhotoUrl(tinyPng)).toBe(tinyPng);
    expect(
      sanitizeStudentPhotoUrl("https://evil.example/pic.jpg"),
    ).toBeUndefined();
    expect(sanitizeStudentPhotoUrl("javascript:alert(1)")).toBeUndefined();
    expect(
      sanitizeStudentPhotoUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="),
    ).toBeUndefined();
  });

  it("estimates Base64 DataURL binary byte size accurately and enforces 30 KB cap", () => {
    expect(MAX_STUDENT_PHOTO_BYTES).toBe(30 * 1024);
    expect(estimateDataUrlBytes(tinyPng)).toBe(68);
    expect(estimateDataUrlBytes("not-a-data-url")).toBe(
      Number.POSITIVE_INFINITY,
    );
  });

  it("passes through already-compact photos without re-encoding", async () => {
    const out = await compressStudentPhotoDataUrl(tinyPng);
    expect(out).toBe(tinyPng);
    const list = await optimizeStudentsPhotos([
      { id: "s1", photoUrl: tinyPng },
      { id: "s2", photoUrl: undefined },
    ]);
    expect(list).toHaveLength(2);
    expect(list[0]?.photoUrl).toBe(tinyPng);
    expect(list[1]?.photoUrl).toBeUndefined();
  });

  it("rejects SVG and non-raster uploads immediately in compressStudentPhoto and compressSchoolAsset", async () => {
    const fakeSvg = { type: "image/svg+xml", name: "x.svg" } as File;
    await expect(compressStudentPhoto(fakeSvg)).rejects.toThrow(
      /শুধুমাত্র PNG, JPG, WebP বা GIF ছবি/,
    );
    await expect(compressSchoolAsset(fakeSvg, "logo")).rejects.toThrow(
      /শুধুমাত্র PNG, JPG, WebP বা GIF ছবি/,
    );
  });
});
