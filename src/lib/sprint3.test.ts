import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeServerRecord } from "../repositories/supabaseSyncGateway";

describe("Sprint 3 — Cloud Sync Parity (normalizeServerRecord & SQL migration)", () => {
  it("maps student photo_url and special_needs from snake_case to camelCase", () => {
    const normalized = normalizeServerRecord({
      id: "stu-1",
      school_id: "school-1",
      class_id: 5,
      roll: 1,
      name: "আরিফ হাসান",
      photo_url: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
      special_needs: true,
      blood_group: "O+",
      deleted_at: null,
    });

    expect(normalized).toEqual({
      id: "stu-1",
      schoolId: "school-1",
      classId: 5,
      roll: 1,
      name: "আরিফ হাসান",
      photoUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
      specialNeeds: true,
      bloodGroup: "O+",
    });
  });

  it("preserves explicit false for special_needs while omitting null media columns", () => {
    const normalized = normalizeServerRecord({
      id: "stu-2",
      photo_url: null,
      special_needs: false,
    });

    expect(normalized).toEqual({
      id: "stu-2",
      specialNeeds: false,
    });
    expect("photoUrl" in (normalized ?? {})).toBe(false);
  });

  it("maps school head_teacher_signature_url and school_seal_url from snake_case to camelCase", () => {
    const normalized = normalizeServerRecord({
      id: "school-1",
      name: "বেজখন্ড সরকারি প্রাথমিক বিদ্যালয়",
      logo_data_url: "data:image/png;base64,iVBORw0KGgo=",
      head_teacher_signature_url: "data:image/png;base64,SIGDATA==",
      school_seal_url: "data:image/png;base64,SEALDATA==",
      post_office: "মাত্রাই",
    });

    expect(normalized).toEqual({
      id: "school-1",
      name: "বেজখন্ড সরকারি প্রাথমিক বিদ্যালয়",
      logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      headTeacherSignatureUrl: "data:image/png;base64,SIGDATA==",
      schoolSealUrl: "data:image/png;base64,SEALDATA==",
      postOffice: "মাত্রাই",
    });
  });

  it("migration SQL defines all 4 columns, length guards, and apply_sync_mutation parity", () => {
    const migrationPath = resolve(
      process.cwd(),
      "supabase/migrations/20261226000001_media_and_special_needs_sync.sql",
    );
    const sql = readFileSync(migrationPath, "utf8");

    expect(sql).toContain("ADD COLUMN IF NOT EXISTS photo_url TEXT");
    expect(sql).toContain(
      "ADD COLUMN IF NOT EXISTS special_needs BOOLEAN NOT NULL DEFAULT FALSE",
    );
    expect(sql).toContain(
      "ADD COLUMN IF NOT EXISTS head_teacher_signature_url TEXT",
    );
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS school_seal_url TEXT");
    expect(sql).toContain("char_length(photo_url) <= 200000");
    expect(sql).toContain("char_length(head_teacher_signature_url) <= 200000");
    expect(sql).toContain("char_length(school_seal_url) <= 200000");
    expect(sql).toContain("p_payload ? 'photoUrl'");
    expect(sql).toContain("p_payload ? 'specialNeeds'");
    expect(sql).toContain("p_payload ? 'headTeacherSignatureUrl'");
    expect(sql).toContain("p_payload ? 'schoolSealUrl'");
  });
});
