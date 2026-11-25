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
import StudentSearch from "./StudentSearch";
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
      attendance: 84,
    },
    {
      schoolId: "school",
      id: "1_2",
      classId: 1,
      roll: 2,
      name: "রিয়া",
      marks: {},
      termMarks: { term1: {} },
      attendance: 96,
    },
  ]);
}

describe("FLNCommandCenter (G1-G4 + 10-Skill Entry & Attendance Best Trending)", () => {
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

    fireEvent.click(screen.getByText(/প্রথম — মূল্যায়ন প্রয়োজন/));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("FLN মার্ক এন্ট্রি ফর্ম")).toBeInTheDocument();
    expect(
      (within(dialog).getByLabelText("শিক্ষার্থী নির্বাচন") as HTMLSelectElement)
        .value,
    ).toBe("1_2");

    fireEvent.click(within(dialog).getByRole("button", { name: /সংরক্ষণ করুন/ }));
    await waitFor(() =>
      expect(within(dialog).getByRole("alert")).toHaveTextContent(/মান আবশ্যক/),
    );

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

    await waitFor(() => {
      expect(screen.getByText(/প্রথম — মূল্যায়ন সম্পন্ন/)).toBeInTheDocument();
      expect(screen.getByText("০/২")).toBeInTheDocument();
    });

    const studentCard = screen
      .getAllByRole("button")
      .find(
        (b) =>
          b.textContent?.includes("মেঘনা") && b.textContent?.includes("রোল ১"),
      );
    expect(studentCard).toBeDefined();
    fireEvent.click(studentCard!);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  }, 10000);

  it("G2 & G3: embeds number entry section and saves daily attendance with Bengali summary", async () => {
    await seedCockpitData();
    render(
      <Wrapper>
        <FLNCommandCenter />
      </Wrapper>,
    );

    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: "নম্বর এন্ট্রি" }),
      ).toBeInTheDocument(),
    );
    expect(await screen.findByLabelText("রিয়া — বাংলা")).toBeInTheDocument();

    const attSection = screen.getByRole("region", { name: "দৈনিক উপস্থিতি" });
    expect(
      within(attSection).getByText("আজ উপস্থিত ০ / মোট ২"),
    ).toBeInTheDocument();

    const meghnaGroup = within(attSection).getByRole("group", {
      name: "মেঘনা উপস্থিতি",
    });
    const riyaGroup = within(attSection).getByRole("group", {
      name: "রিয়া উপস্থিতি",
    });

    fireEvent.click(
      within(meghnaGroup).getByRole("button", { name: "উপস্থিত" }),
    );
    fireEvent.click(within(riyaGroup).getByRole("button", { name: "অনুপস্থিত" }));

    expect(
      within(attSection).getByText("আজ উপস্থিত ১ / মোট ২"),
    ).toBeInTheDocument();

    fireEvent.click(
      within(attSection).getByRole("button", { name: /সংরক্ষণ করুন/ }),
    );
    await waitFor(async () => {
      const saved = await db.attendance.toArray();
      expect(saved).toHaveLength(2);
      expect(saved.find((r) => r.studentId === "1_1")?.status).toBe("present");
      expect(saved.find((r) => r.studentId === "1_2")?.status).toBe("absent");
    });
  });

  it("G4 & T2: saving marks dynamically updates Cockpit, SkillGapHeatmap, and ReportCard without reload", async () => {
    await seedCockpitData();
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

    expect(
      screen.queryByText("বাংলাদেশ জাতীয় শিক্ষাক্রম • FLN সার্বিক মানদণ্ড"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("১/২")).toBeInTheDocument();
    expect(await screen.findByText(/মুলতুবি/)).toBeInTheDocument();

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

    await waitFor(() => {
      expect(screen.getByText(/প্রথম — মূল্যায়ন সম্পন্ন/)).toBeInTheDocument();
      expect(screen.getByText("০/২")).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(screen.getByText(/অনুত্তীর্ণ \(Not Promoted\)/)).toBeInTheDocument();
      expect(screen.getByText("30 / 150")).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(screen.getAllByText("৫০%").length).toBeGreaterThan(0);
    });
  }, 10000);

  it("renders Attendance Best Trending widget and saves FLN 10-skill entry to auto-update Heatmap & ReportCard", async () => {
    await seedCockpitData();
    await db.classes.put({
      schoolId: "school",
      id: 2,
      name: "দ্বিতীয়",
      subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
    });
    await db.students.put({
      schoolId: "school",
      id: "2_1",
      classId: 2,
      roll: 1,
      name: "তানভীর",
      marks: { বাংলা: 45 },
      attendance: 98,
    });

    render(
      <Wrapper initialEntry="/app/report-card?classId=1&studentId=1_1">
        <div>
          <FLNCommandCenter />
          <ReportCard />
        </div>
      </Wrapper>,
    );

    const bestWidget = await screen.findByLabelText(
      "উপস্থিতি ও বেস্ট ট্রেন্ডিং উইজেট",
    );
    await waitFor(() => {
      expect(bestWidget.textContent).toContain("দ্বিতীয় শ্রেণি");
      expect(bestWidget.textContent).toContain("৯৮%");
      expect(bestWidget.textContent).toContain("তানভীর");
    });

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

    await waitFor(async () => {
      const saved = await db.flnPhases.get("1_1_baseline_bangla");
      expect(saved?.scores?.bn_1).toBe(2);
    });

    const heatmapSection = screen.getByLabelText("FLN স্কিল-গ্যাপ হিটম্যাপ");
    await waitFor(() => {
      expect(heatmapSection.textContent).toContain("১০০%");
      expect(heatmapSection.textContent).toContain("১/১ জন");
    });

    // ReportCard auto-reflects the entered score 2 (20%)
    await waitFor(() => {
      expect(screen.getByText("2 (20%)")).toBeInTheDocument();
    });
  });

  it("uses FLN ককপিট heading, omits redundant clutter, and auto-updates ReportCard, Heatmap & StudentSearch on daily attendance save", async () => {
    await seedCockpitData();
    render(
      <Wrapper initialEntry="/app/report-card?classId=1&studentId=1_2">
        <div>
          <FLNCommandCenter />
          <SkillGapHeatmap />
          <ReportCard />
          <StudentSearch />
        </div>
      </Wrapper>,
    );

    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: /FLN ককপিট/ }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText("বেইজলাইন সার্ভে")).not.toBeInTheDocument();
    expect(screen.queryByText("স্কিল-গ্যাপ বিশ্লেষণ")).not.toBeInTheDocument();

    const attSection = screen.getByRole("region", { name: "দৈনিক উপস্থিতি" });
    const meghnaGroup = within(attSection).getByRole("group", {
      name: "মেঘনা উপস্থিতি",
    });
    const riyaGroup = within(attSection).getByRole("group", {
      name: "রিয়া উপস্থিতি",
    });

    fireEvent.click(
      within(meghnaGroup).getByRole("button", { name: "উপস্থিত" }),
    );
    fireEvent.click(within(riyaGroup).getByRole("button", { name: "অনুপস্থিত" }));
    fireEvent.click(
      within(attSection).getByRole("button", { name: /সংরক্ষণ করুন/ }),
    );

    await waitFor(async () => {
      const r = await db.students.get("1_2");
      expect(r?.attendance).toBe(0);
    });

    // ReportCard (for 1_2), Heatmap, and StudentSearch all reflect daily attendance update live
    await waitFor(() => {
      expect(screen.getAllByText(/0%/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/১\/২/).length).toBeGreaterThan(0);
    });
  });
});
