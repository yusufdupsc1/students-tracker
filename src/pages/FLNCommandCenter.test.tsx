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
import SkillGapHeatmap from "./SkillGapHeatmap";
import ReportCard from "./ReportCard";
import { AuthProvider } from "../contexts/AuthContext";
import { ToastProvider } from "../components/Toast";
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
  initialEntry = "/app",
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

async function seedCockpitData() {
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
      termMarks: { term1: { বাংলা: 45, English: 45, গণিত: 45 } },
    },
    {
      schoolId: "school",
      id: "1_2",
      classId: 1,
      roll: 2,
      name: "রিয়া",
      marks: {},
      termMarks: { term1: {} },
    },
  ]);
}

describe("FLNCommandCenter (G1, G2, G3, G4)", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    localStorage.clear();
    loadProfileMock.mockResolvedValue(PROFILE);
    getStoredSessionMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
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
    vi.restoreAllMocks();
  });

  it("G1 & T3: opens mark entry modal from student card and action feed, validates invalid input, and saves marks", async () => {
    await seedCockpitData();
    render(
      <Wrapper>
        <FLNCommandCenter />
      </Wrapper>,
    );

    await waitFor(() =>
      expect(screen.getByText(/প্রথম — মূল্যায়ন প্রয়োজন/)).toBeInTheDocument(),
    );
    expect(screen.getByText("১/২")).toBeInTheDocument();

    // Click action feed "মূল্যায়ন প্রয়োজন" card -> opens modal pre-selected to pending student রিয়া
    fireEvent.click(screen.getByText(/প্রথম — মূল্যায়ন প্রয়োজন/));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("FLN মার্ক এন্ট্রি ফর্ম")).toBeInTheDocument();
    expect(
      (
        within(dialog).getByLabelText(
          "শিক্ষার্থী নির্বাচন",
        ) as HTMLSelectElement
      ).value,
    ).toBe("1_2");

    // T3: submitting completely empty marks is rejected
    fireEvent.click(within(dialog).getByRole("button", { name: /সংরক্ষণ করুন/ }));
    await waitFor(() =>
      expect(within(dialog).getByRole("alert")).toHaveTextContent(/মান আবশ্যক/),
    );

    // T3: negative & over-max rejected
    const bnInput = within(dialog).getByLabelText("বাংলা নম্বর");
    fireEvent.change(bnInput, { target: { value: "-৫" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /সংরক্ষণ করুন/ }));
    await waitFor(() =>
      expect(within(dialog).getAllByRole("alert").length).toBeGreaterThan(0),
    );

    fireEvent.change(bnInput, { target: { value: "৬০" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /সংরক্ষণ করুন/ }));
    await waitFor(() =>
      expect(
        within(dialog).getAllByText(/বেশি হতে পারবে না/).length,
      ).toBeGreaterThan(0),
    );

    // Valid marks in Bengali & English digits save cleanly and update cockpit live
    fireEvent.change(bnInput, { target: { value: "৪০" } });
    fireEvent.change(within(dialog).getByLabelText("English নম্বর"), {
      target: { value: "40" },
    });
    fireEvent.change(within(dialog).getByLabelText("গণিত নম্বর"), {
      target: { value: "40" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /সংরক্ষণ করুন/ }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );

    // Action feed count dynamically updates from ১/২ to ০/২ (মূল্যায়ন সম্পন্ন)
    await waitFor(() => {
      expect(screen.getByText(/প্রথম — মূল্যায়ন সম্পন্ন/)).toBeInTheDocument();
      expect(screen.getByText("০/২")).toBeInTheDocument();
    });

    // Clicking student card also opens modal
    const studentCard = screen
      .getAllByRole("button")
      .find((b) => b.textContent?.includes("মেঘনা") && b.textContent?.includes("রোল ১"));
    expect(studentCard).toBeDefined();
    fireEvent.click(studentCard!);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("G2 & G3: embeds number entry section and saves attendance with Bengali summary", async () => {
    await seedCockpitData();
    render(
      <Wrapper>
        <FLNCommandCenter />
      </Wrapper>,
    );

    // G2 embedded number entry section present
    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: "নম্বর এন্ট্রি" }),
      ).toBeInTheDocument(),
    );
    expect(
      await screen.findByLabelText("রিয়া — বাংলা"),
    ).toBeInTheDocument();

    // G3 Attendance widget present with initial summary ০ / মোট ২
    const attSection = screen.getByRole("region", { name: "দৈনিক উপস্থিতি" });
    expect(within(attSection).getByText("আজ উপস্থিত ০ / মোট ২")).toBeInTheDocument();

    const meghnaGroup = within(attSection).getByRole("group", {
      name: "মেঘনা উপস্থিতি",
    });
    const riyaGroup = within(attSection).getByRole("group", {
      name: "রিয়া উপস্থিতি",
    });

    fireEvent.click(within(meghnaGroup).getByRole("button", { name: "উপস্থিত" }));
    fireEvent.click(within(riyaGroup).getByRole("button", { name: "অনুপস্থিত" }));

    expect(within(attSection).getByText("আজ উপস্থিত ১ / মোট ২")).toBeInTheDocument();

    fireEvent.click(within(attSection).getByRole("button", { name: /সংরক্ষণ করুন/ }));
    await waitFor(async () => {
      const saved = await db.attendance.toArray();
      expect(saved).toHaveLength(2);
      expect(saved.find((r) => r.studentId === "1_1")?.status).toBe("present");
      expect(saved.find((r) => r.studentId === "1_2")?.status).toBe("absent");
    });
  });

  it("G4 & T2: saving marks dynamically updates Cockpit, SkillGapHeatmap, and ReportCard without reload", async () => {
    await seedCockpitData();
    // Pre-mark রিয়া as low-performing? Start empty, then save low marks (10/50 = 20% < 40%)
    render(
      <Wrapper initialEntry="/app/report-card?classId=1&studentId=1_2">
        <div>
          <FLNCommandCenter />
          <SkillGapHeatmap />
          <ReportCard />
        </div>
      </Wrapper>,
    );

    await waitFor(() =>
      expect(screen.getByText(/প্রথম — মূল্যায়ন প্রয়োজন/)).toBeInTheDocument(),
    );

    // Initial cockpit average: (90% + 0%) / 2 = 45.0%
    expect(screen.getByText("৪৫.০%")).toBeInTheDocument();
    // Initial ReportCard for রিয়া shows Incomplete / pending
    expect(await screen.findByText(/মুলতুবি/)).toBeInTheDocument();

    // Save marks for রিয়া via embedded number entry (G2) or modal (G1)
    fireEvent.click(screen.getByText(/প্রথম — মূল্যায়ন প্রয়োজন/));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("বাংলা নম্বর"), {
      target: { value: "10" },
    });
    fireEvent.change(within(dialog).getByLabelText("English নম্বর"), {
      target: { value: "10" },
    });
    fireEvent.change(within(dialog).getByLabelText("গণিত নম্বর"), {
      target: { value: "10" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /সংরক্ষণ করুন/ }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );

    // Verify all 3 views updated dynamically without reload:
    // 1. Cockpit overall average AND skill-gap bars: (90% + 20%) / 2 = 55.0%, pending 0/2
    await waitFor(() => {
      expect(screen.getAllByText("৫৫.০%").length).toBeGreaterThanOrEqual(4);
      expect(screen.getByText("০/২")).toBeInTheDocument();
    });

    // 2. ReportCard for রিয়া updates from Pending to Not Promoted (Fail at 20%)
    await waitFor(() => {
      expect(screen.getByText(/অনুত্তীর্ণ \(Not Promoted\)/)).toBeInTheDocument();
      expect(screen.getByText("30 / 150")).toBeInTheDocument();
    });

    // 3. SkillGapHeatmap reflects updated at-risk % (রিয়া at 20% < 40% cutoff => 50% at-risk in Class 1)
    await waitFor(() => {
      expect(screen.getAllByText("৫০%").length).toBeGreaterThan(0);
    });
  });
});
