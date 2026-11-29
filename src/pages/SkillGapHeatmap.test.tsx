import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SkillGapHeatmap from "./SkillGapHeatmap";
import { db } from "../db/schema";
import * as AuthContextModule from "../contexts/AuthContext";
import { deriveActorFromVerifiedUser } from "../auth/policy";
import type { LocalProfile } from "../types";

const PROFILE: LocalProfile = {
  id: "u1",
  email: "teacher@school.edu.bd",
  full_name: "শিক্ষক",
  role: "teacher",
  approved: true,
  assignedClassIds: [1],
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

describe("SkillGapHeatmap page", () => {
  beforeEach(async () => {
    await db.school.clear();
    await db.classes.clear();
    await db.students.clear();
    await db.flnPhases.clear();
    await db.attendance.clear();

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
      name: "অরণ্য",
      marks: {},
    });
    await db.flnPhases.put({
      schoolId: "school",
      id: "1_1_baseline_bangla",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      subject: "bangla",
      scores: { bn_1: 5 }, // 5/30 = 16.7% -> at-risk
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders FLN skill gap matrix and responds to subject and phase switches", async () => {
    render(
      <MemoryRouter
        initialEntries={["/app/skill-gap?subject=bangla&phase=baseline"]}
      >
        <SkillGapHeatmap />
      </MemoryRouter>,
    );

    await waitFor(
      () => {
        expect(screen.getAllByText(/স্কিল-গ্যাপ হিটম্যাপ/).length).toBeGreaterThan(
          0,
        );
        expect(screen.getByText("১/১ জন")).toBeInTheDocument();
      },
      { timeout: 3500 },
    );

    fireEvent.click(screen.getByRole("button", { name: "গণিত রুব্রিক" }));
    await waitFor(
      () => {
        expect(
          screen.getByText(/এখনও FLN রুব্রিক নম্বর এন্ট্রি করা হয়নি/),
        ).toBeInTheDocument();
      },
      { timeout: 3500 },
    );
  });
});
