import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import QrIds from "./QrIds";
import { db } from "../db/schema";
import * as AuthContextModule from "../contexts/AuthContext";
import { deriveActorFromVerifiedUser } from "../auth/policy";
import type { LocalProfile } from "../types";

const qrPayloads: string[] = [];

vi.mock("qrcode", () => ({
  default: {
    toDataURL: vi.fn(async (text: string) => {
      qrPayloads.push(text);
      return `data:image/png;base64,MOCK_${qrPayloads.length}`;
    }),
  },
}));

const PROFILE: LocalProfile = {
  id: "u1",
  email: "admin@school.edu.bd",
  full_name: "প্রধান শিক্ষক",
  role: "admin",
  approved: true,
  school_id: "school",
  school: {
    id: "school",
    name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
    village: "",
    postOffice: "",
    upazila: "",
    district: "",
  },
  created_at: "t",
  updated_at: "t",
};

describe("QrIds page", () => {
  beforeEach(async () => {
    qrPayloads.length = 0;
    await db.classes.clear();
    await db.students.clear();
    await db.school.clear();

    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      user: { id: "u1", email: PROFILE.email },
      profile: PROFILE,
      actor: deriveActorFromVerifiedUser(PROFILE),
      loading: false,
      dbInitError: null,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
      changePassword: vi.fn(),
    });

    await db.school.put(PROFILE.school);
    await db.classes.put({
      schoolId: "school",
      id: 1,
      name: "প্রথম",
      subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
    });
    await db.students.put({
      schoolId: "school",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "মেঘনা",
      phone: "01712345678",
      marks: {},
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("generates single-line URL QR payloads with classId and without plaintext guardian phone", async () => {
    render(
      <MemoryRouter>
        <QrIds />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(qrPayloads.length).toBeGreaterThan(0);
    });

    const payload = qrPayloads[0];
    expect(payload).not.toContain("\n");
    expect(payload).toContain("/app/report-card?classId=1&studentId=1_1");
    expect(payload).not.toContain("01712345678");

    // On-screen and print caption include classId and masked guardian phone
    expect(screen.getAllByText(/017\*\*\*\*5678/).length).toBeGreaterThan(0);
    expect(
      screen.getByText("/app/report-card?classId=1&studentId=1_1"),
    ).toBeInTheDocument();
  });
});
