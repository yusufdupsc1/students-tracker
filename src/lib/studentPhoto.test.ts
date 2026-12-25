import { describe, expect, it } from "vitest";
import { getStudentInitials, sanitizeStudentPhotoUrl } from "./studentPhoto";

describe("studentPhoto helpers", () => {
  it("extracts Bengali and English initials cleanly", () => {
    expect(getStudentInitials("আরিফ হাসান")).toBe("আহ");
    expect(getStudentInitials("মেঘনা")).toBe("মে");
    expect(getStudentInitials("Rahim Uddin")).toBe("RU");
    expect(getStudentInitials("")).toBe("শি");
  });

  it("allows valid raster data URLs and rejects unsafe URLs", () => {
    const tinyPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    expect(sanitizeStudentPhotoUrl(tinyPng)).toBe(tinyPng);
    expect(
      sanitizeStudentPhotoUrl("https://evil.example/pic.jpg"),
    ).toBeUndefined();
    expect(sanitizeStudentPhotoUrl("javascript:alert(1)")).toBeUndefined();
    expect(
      sanitizeStudentPhotoUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="),
    ).toBeUndefined();
  });
});
