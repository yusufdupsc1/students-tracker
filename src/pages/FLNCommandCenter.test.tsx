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
import FLNCommandCenter from "./FLNCommandCenter";
import ReportCard from "./ReportCard";
import { AuthProvider } from "../contexts/AuthContext";
import { ToastProvider } from "../contexts/ToastContext";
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

function Wrapper({
  children,
  initialEntry = "/app/fln",
}: {
  children: React.ReactNode;
  initialEntry?: string;
}) {
  return (
    <MemoryRouter
      initialEntries={[initialEntry]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AuthProvider>
        <ToastProvider>{children}</ToastProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

async function seedFLNCockpitData() {
  await db.school.put({
    id: "school",
    name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
    village: "",
    postOffice: "",
    upazila: "",
    district: "",
  });
  await db.gradingScale.bulkPut([
    { schoolId: "school", minPercent: 0, gpa: 0, grade: "F", remark: "চেষ্টা" },
    {
      schoolId: "school",
      minPercent: 80,
      gpa: 5,
      grade: "A+",
      remark: "অসাধারণ",
    },
  ]);
  await db.classes.bulkPut([
    {
      schoolId: "school",
      id: 1,
      name: "প্রথম",
      subjects: [
        { id: "bn", name: "বাংলা", fullMarks: 50 },
        { id: "en", name: "English", fullMarks: 50 },
        { id: "mt", name: "গণিত", fullMarks: 50 },
      ],
    },
  ]);
  await db.students.bulkPut([
    {
      schoolId: "school",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "মেঘনা",
      marks: { বাংলা: 45, English: 45, গণিত: 45 },
      attendance: 84,
    },
    {
      schoolId: "school",
      id: "1_2",
      classId: 1,
      roll: 2,
      name: "রিয়া",
      marks: {},
      attendance: 96,
    },
  ]);
}

describe("FLNCommandCenter (Pure FLN Cockpit)", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    loadProfileMock.mockResolvedValue(PROFILE);
    getStoredSessionMock.mockReturnValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      lastAuth: new Date().toISOString(),
    });
    await db.school.clear();
    await db.gradingScale.clear();
    await db.classes.clear();
    await db.students.clear();
    await db.flnPhases.clear();
    await db.mtrRecords.clear();
    await db.attendance.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows only FLN-specific sections and updates FLN KPIs, Heatmap, Phase Progress, and ReportCard on 10-skill save", async () => {
    await seedFLNCockpitData();
    render(
      <Wrapper initialEntry="/app/report-card?classId=1&studentId=1_1">
        <div>
          <FLNCommandCenter />
          <ReportCard />
        </div>
      </Wrapper>,
    );

    expect(
      await screen.findByRole("heading", { name: /FLN ককপিট/ }),
    ).toBeInTheDocument();

    // Non-FLN widgets (Dashboard circular gauge, Daily Attendance form, Term DataEntryConsole) must NOT be inside FLN ককপিট
    expect(
      screen.queryByText(/বাংলাদেশ জাতীয় শিক্ষাক্রম/),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "দৈনিক উপস্থিতি" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "নম্বর এন্ট্রি" }),
    ).not.toBeInTheDocument();

    const kpiRegion = screen.getByRole("region", {
      name: "FLN দক্ষতা সারসংক্ষেপ",
    });
    expect(await within(kpiRegion).findByText("০/২")).toBeInTheDocument();

    const entryPanel = screen.getByLabelText("FLN ১০-দক্ষতা ডেটা এন্ট্রি প্যানেল");
    expect(entryPanel.textContent).toContain(
      "নির্বাচিত ১০টি দক্ষতা (১০/১০ সক্রিয়)",
    );

    const skillInput = within(entryPanel).getByLabelText(
      "মেঘনা — বর্ণ-ধ্বনি শনাক্তকরণ",
    );
    fireEvent.change(skillInput, { target: { value: "২" } });

    fireEvent.click(
      within(entryPanel).getByRole("button", { name: /সংরক্ষণ করুন/ }),
    );

    await waitFor(
      async () => {
        const saved = await db.flnPhases
          .where("[schoolId+studentId+phase+subject]")
          .equals(["school", "1_1", "baseline", "bangla"])
          .first();
        expect(saved?.scores?.bn_1).toBe(2);
      },
      { timeout: 3500 },
    );

    await waitFor(() => {
      expect(within(kpiRegion).getByText("১/২")).toBeInTheDocument();
      expect(within(kpiRegion).getByText("১ জন")).toBeInTheDocument();
    });

    const heatmapSection = screen.getByLabelText("FLN স্কিল-গ্যাপ হিটম্যাপ");
    await waitFor(() => {
      expect(heatmapSection.textContent).toContain("১০০%");
      expect(heatmapSection.textContent).toContain("১/১ জন");
    });

    const progressRegion = screen.getByRole("region", {
      name: "শ্রেণিভিত্তিক FLN পর্যায় অগ্রগতি",
    });
    expect(
      within(progressRegion).getByText("বেইজলাইন ১/২"),
    ).toBeInTheDocument();

    // ReportCard auto-reflects the entered score 2 out of 30 (7%)
    await waitFor(() => {
      expect(screen.getByText("2 (7%)")).toBeInTheDocument();
    });
  }, 10000);

  it("flushes rapid edit on subject switch and unmount without overwriting sibling DB scores", async () => {
    await seedFLNCockpitData();
    await db.flnPhases.put({
      id: "1_1_baseline_bangla",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      subject: "bangla",
      scores: { bn_2: 3 },
      updatedAt: new Date().toISOString(),
    });

    const { unmount } = render(
      <Wrapper>
        <FLNCommandCenter />
      </Wrapper>,
    );

    const entryPanel = await screen.findByLabelText(
      "FLN ১০-দক্ষতা ডেটা এন্ট্রি প্যানেল",
    );
    const skillInput = within(entryPanel).getByLabelText(
      "মেঘনা — বর্ণ-ধ্বনি শনাক্তকরণ",
    );
    fireEvent.change(skillInput, { target: { value: "২" } });

    // Switch subject tab immediately BEFORE 500ms debounce expires
    fireEvent.click(
      within(entryPanel).getByRole("button", { name: "গণিত (১০ দক্ষতা)" }),
    );

    await waitFor(async () => {
      const rec = await db.flnPhases.get("1_1_baseline_bangla");
      expect(rec?.scores?.bn_1).toBe(2);
      expect(rec?.scores?.bn_2).toBe(3); // sibling DB score preserved via tx read-modify-write
    });

    // Edit math skill and unmount immediately without waiting 500ms
    const mathInput = await within(entryPanel).findByLabelText(
      "মেঘনা — সংখ্যা শনাক্তকরণ",
    );
    fireEvent.change(mathInput, { target: { value: "৩" } });
    unmount();

    await waitFor(async () => {
      const recMath = await db.flnPhases
        .where("[schoolId+studentId+phase+subject]")
        .equals(["school", "1_1", "baseline", "math"])
        .first();
      expect(recMath?.scores?.math_1).toBe(3);
    });
  }, 10000);

  it("isolates 1-second LiveClock ticks so FLNCommandCenter grid stays stable across seconds", async () => {
    await seedFLNCockpitData();
    vi.useFakeTimers();
    try {
      render(
        <Wrapper>
          <FLNCommandCenter />
        </Wrapper>,
      );

      // Flush initial async Dexie useLiveQuery microtasks
      await vi.advanceTimersByTimeAsync(50);

      const clockLabel = screen.getByText("সময়:").nextElementSibling;
      expect(clockLabel).not.toBeNull();
      const firstTick = clockLabel?.textContent;

      await vi.advanceTimersByTimeAsync(2100);
      const secondTick = clockLabel?.textContent;
      expect(secondTick).not.toBe(firstTick);
    } finally {
      vi.useRealTimers();
    }
  });
});
