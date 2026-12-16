import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Dashboard from "./Dashboard";
import { AuthProvider } from "../contexts/AuthContext";
import { db } from "../db/schema";
import * as localAuth from "../lib/localAuth";
import type { LocalProfile } from "../types";

vi.mock("../lib/localAuth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/localAuth")>();
  return {
    ...actual,
    loadProfileLocal: vi.fn(),
    getStoredSession: vi.fn(),
  };
});

const loadProfileMock = vi.mocked(localAuth.loadProfileLocal);
const getStoredSessionMock = vi.mocked(localAuth.getStoredSession);

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver =
    MockResizeObserver as unknown as typeof ResizeObserver;
}

const PROFILE: LocalProfile = {
  id: "u1",
  email: "teacher@school.edu.bd",
  full_name: "শিক্ষক",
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

describe("Dashboard page", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    loadProfileMock.mockResolvedValue(PROFILE);
    getStoredSessionMock.mockResolvedValue({
      id: "u1",
      email: PROFILE.email,
    });
    await db.school.clear();
    await db.gradingScale.clear();
    await db.classes.clear();
    await db.students.clear();
    await db.attendance.clear();

    await db.school.put({
      id: "school",
      name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      village: "",
      postOffice: "",
      upazila: "",
      district: "",
    });
    await db.gradingScale.bulkPut([
      {
        schoolId: "school",
        minPercent: 0,
        gpa: 0,
        grade: "F",
        remark: "চেষ্টা",
      },
      {
        schoolId: "school",
        minPercent: 40,
        gpa: 2,
        grade: "C",
        remark: "সন্তোষজনক",
      },
      {
        schoolId: "school",
        minPercent: 80,
        gpa: 5,
        grade: "A+",
        remark: "অসাধারণ",
      },
    ]);
    await db.classes.put({
      schoolId: "school",
      id: 1,
      name: "প্রথম",
      subjects: [
        { id: "bn", name: "বাংলা", fullMarks: 50 },
        { id: "en", name: "English", fullMarks: 50 },
      ],
    });
    await db.students.bulkPut([
      {
        schoolId: "school",
        id: "1_1",
        classId: 1,
        roll: 1,
        name: "মেঘনা",
        marks: { বাংলা: 45, English: 45 },
      },
      {
        schoolId: "school",
        id: "1_2",
        classId: 1,
        roll: 2,
        name: "রিয়া",
        marks: {},
      },
    ]);
  });

  afterEach(() => {
    cleanup();
  });

  it("renders Bangladesh flag gauge and 5 KPI stats live on Dashboard", async () => {
    render(
      <MemoryRouter initialEntries={["/app"]}>
        <AuthProvider>
          <Dashboard />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/বাংলাদেশ জাতীয় শিক্ষাক্রম • সার্বিক মূল্যায়ন মানদণ্ড/),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("৯০.০%")).toBeInTheDocument();
    });
    expect(screen.getByText("গ্রেড A+")).toBeInTheDocument();
    expect(screen.getByText("মোট শিক্ষার্থী")).toBeInTheDocument();
    expect(screen.getByText("সক্রিয় শ্রেণি")).toBeInTheDocument();
    expect(screen.getByText("অর্জিত (৮০%+)")).toBeInTheDocument();
    expect(screen.getByText("ঝুঁকিপূর্ণ (<৫০%)")).toBeInTheDocument();
    expect(screen.getByText("মূল্যায়ন বাকি")).toBeInTheDocument();

    // Switch to Analytics tab and verify non-overlapping, explanatory Grade Distribution breakdown
    fireEvent.click(screen.getByRole("button", { name: "গ্রাফ ও অ্যানালিটিক্স" }));

    const gradeList = await screen.findByRole(
      "list",
      {
        name: "গ্রেড বণ্টন তালিকা",
      },
      { timeout: 30000 },
    );
    expect(within(gradeList).getByText("A+")).toBeInTheDocument();
    expect(within(gradeList).getByText("৮০%+")).toBeInTheDocument();
    expect(within(gradeList).getByText("অসম্পূর্ণ")).toBeInTheDocument();
    expect(within(gradeList).getAllByText("১ জন").length).toBe(2);
    expect(within(gradeList).getAllByText("৫০%").length).toBe(2);
  }, 30000);

  it("displays configured school.academicYear and uses dynamic passThreshold from gradingScale", async () => {
    await db.school.put({
      id: "school",
      name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      village: "",
      postOffice: "",
      upazila: "",
      district: "",
      academicYear: "2028",
    });
    // Set strict pass threshold = 50% (no C/D band below 50)
    await db.gradingScale.clear();
    await db.gradingScale.bulkPut([
      {
        schoolId: "school",
        minPercent: 0,
        gpa: 0,
        grade: "F",
        remark: "চেষ্টা",
      },
      {
        schoolId: "school",
        minPercent: 50,
        gpa: 3,
        grade: "B",
        remark: "ভালো",
      },
      {
        schoolId: "school",
        minPercent: 80,
        gpa: 5,
        grade: "A+",
        remark: "ভালো",
      },
    ]);
    await db.students.put({
      schoolId: "school",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "মেঘনা",
      // 20/50 = 40% (would have passed at hardcoded 33%, must FAIL at threshold 50%)
      marks: { বাংলা: 20, English: 45 },
    });

    render(
      <MemoryRouter initialEntries={["/app"]}>
        <AuthProvider>
          <Dashboard />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("২০২৮")).toBeInTheDocument();
      expect(screen.getAllByText("0%").length).toBeGreaterThan(0);
    });
  });
});
