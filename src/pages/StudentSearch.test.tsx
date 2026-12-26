import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import StudentSearch from "./StudentSearch";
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

describe("StudentSearch page", () => {
  beforeEach(async () => {
    localStorage.clear();
    await db.classes.clear();
    await db.students.clear();
    await db.gradingScale.clear();
    await db.mtrRecords.clear();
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

    await db.classes.put({
      schoolId: "school",
      id: 1,
      name: "প্রথম",
      subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
    });
    await db.gradingScale.bulkPut([
      {
        schoolId: "school",
        minPercent: 0,
        gpa: 0,
        grade: "F",
        remark: "চেষ্টা",
      },
      { schoolId: "school", minPercent: 33, gpa: 1, grade: "D", remark: "পাস" },
      {
        schoolId: "school",
        minPercent: 80,
        gpa: 5,
        grade: "A+",
        remark: "ভালো",
      },
    ]);
    await db.students.bulkPut([
      {
        schoolId: "school",
        id: "1_1",
        classId: 1,
        roll: 1,
        // Stored NFD form to verify NFC canonicalization during search
        name: "জয়".normalize("NFD"),
        marks: { বাংলা: 45 },
      },
      {
        schoolId: "school",
        id: "1_2",
        classId: 1,
        roll: 2,
        name: "রহিম",
        marks: { বাংলা: 30 },
        attendance: 85,
      },
    ]);
    await db.attendance.bulkPut([
      {
        id: "1_1_2026-11-01",
        schoolId: "school",
        classId: 1,
        studentId: "1_1",
        date: "2026-11-01",
        status: "present",
        updatedAt: "2026-11-01T10:00:00Z",
      },
      {
        id: "1_1_2026-11-02",
        schoolId: "school",
        classId: 1,
        studentId: "1_1",
        date: "2026-11-02",
        status: "absent",
        updatedAt: "2026-11-02T10:00:00Z",
      },
    ]);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("derives attendance from db.attendance with manual fallback and searches across NFC/NFD", async () => {
    render(
      <MemoryRouter>
        <StudentSearch />
      </MemoryRouter>,
    );

    // 1_1 has 1 present / 2 days => 50%, 1_2 falls back to manual 85%
    await waitFor(() => {
      expect(screen.getByText("৫০%")).toBeInTheDocument();
      expect(screen.getByText("৮৫%")).toBeInTheDocument();
    });

    // Searching in NFC matches NFD stored name "জয়"
    const input = screen.getByLabelText("শিক্ষার্থী অনুসন্ধান");
    fireEvent.change(input, { target: { value: "জয়".normalize("NFC") } });

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "জয়" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "রহিম" })).toBeNull();
    });
  });

  it("renders '—' instead of 100 when a student has neither daily nor manual attendance", async () => {
    await db.attendance.clear();

    render(
      <MemoryRouter>
        <StudentSearch />
      </MemoryRouter>,
    );

    await waitFor(() => {
      const attLabels = screen.getAllByText((_, el) =>
        Boolean(
          el?.tagName === "SPAN" && el.textContent?.startsWith("উপস্থিতি:"),
        ),
      );
      expect(attLabels.some((el) => el.textContent?.includes("—"))).toBe(true);
      expect(screen.queryByText("১০০%")).toBeNull();
    });
  });
});
