import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ReportCard from "./ReportCard";
import { AuthProvider } from "../contexts/AuthContext";
import type { LocalProfile } from "../types";
import { db } from "../db/schema";
import { ToastProvider } from "../contexts/ToastContext";
import * as localAuth from "../lib/localAuth";

function TestWrapper({ children }: { children: React.ReactNode }) {
  return (
    <MemoryRouter initialEntries={["/app/report-card?classId=1&roll=1"]}>
      <AuthProvider>
        <ToastProvider>{children}</ToastProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

vi.mock("../lib/localAuth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/localAuth")>();
  return {
    ...actual,
    loadProfileLocal: vi.fn(),
    getStoredSession: vi.fn(),
  };
});

const loadProfileMock = vi.mocked(localAuth.loadProfileLocal);

async function seedTestData() {
  await db.school.put({
    id: "school",
    name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
    village: "",
    postOffice: "",
    upazila: "",
    district: "",
  });
  await db.classes.bulkPut([
    {
      schoolId: "school",
      id: 1,
      name: "প্রথম",
      subjects: [
        { id: "bn", name: "বাংলা", fullMarks: 50 },
        { id: "en", name: "English", fullMarks: 50 },
      ],
    },
  ]);
  await db.gradingScale.bulkPut([
    { schoolId: "school", minPercent: 0, gpa: 0, grade: "F", remark: "x" },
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
  await db.students.bulkPut([
    {
      schoolId: "school",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "শিক্ষার্থী এক",
      marks: { বাংলা: 40, English: 40 },
      attendance: 90,
    },
  ]);
}

describe("ReportCard page", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    localStorage.clear();
    await db.school.clear();
    await db.classes.clear();
    await db.students.clear();
    await db.gradingScale.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders report card without NaN for a seeded student", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();
    render(
      <TestWrapper>
        <ReportCard />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/ফলাফল কার্ড/)).toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(screen.getAllByText("শিক্ষার্থী এক").length).toBeGreaterThan(0),
    );
    const body = document.body.textContent;
    expect(body).not.toContain("NaN");
  });

  it("renders one .report-card-two-page per student in whole-class mode without NaN", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();
    await db.students.bulkPut([
      {
        schoolId: "school",
        id: "1_2",
        classId: 1,
        roll: 2,
        name: "শিক্ষার্থী দুই",
        marks: { বাংলা: 45, English: 45 },
        attendance: 85,
      },
      {
        schoolId: "school",
        id: "1_3",
        classId: 1,
        roll: 3,
        name: "শিক্ষার্থী তিন",
        marks: { বাংলা: 35, English: 42 },
        attendance: 80,
      },
    ]);
    render(
      <TestWrapper>
        <ReportCard />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/ফলাফল কার্ড/)).toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(screen.getAllByText("শিক্ষার্থী এক").length).toBeGreaterThan(0),
    );

    fireEvent.click(screen.getByRole("button", { name: /পুরো শ্রেণি প্রিন্ট/ }));
    await waitFor(() => {
      expect(document.querySelectorAll(".report-card-two-page").length).toBe(3);
    });
    expect(document.body.textContent).not.toContain("NaN");
  });

  it("sends WhatsApp message when valid phone and consent given", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();
    render(
      <TestWrapper>
        <ReportCard />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/অভিভাবক বার্তা/)).toBeInTheDocument(),
    );
    const waBtn = screen.getByRole("button", {
      name: /অভিভাবক বার্তা \(WhatsApp\)/,
    });
    fireEvent.click(waBtn);
    await waitFor(() =>
      expect(screen.getByLabelText(/অভিভাবকের ফোন নম্বর/)).toBeInTheDocument(),
    );
    fireEvent.change(screen.getByLabelText(/অভিভাবকের ফোন নম্বর/), {
      target: { value: "01712345678" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /পাঠানোর অনুমতি/ }));
    await waitFor(() => {
      const sendBtn = screen.getByRole("link", { name: /WhatsApp-এ খুলুন/ });
      expect(sendBtn).not.toBeDisabled();
    });
  });

  it("displays saved FLN 10-skill scores in progress bars and detailed FLN rubric table", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();
    await db.flnPhases.clear();
    await db.flnPhases.put({
      id: "1_1_baseline_bangla",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      subject: "bangla",
      scores: {
        bn_1: 24,
        bn_2: 7,
      },
      updatedAt: new Date().toISOString(),
    });

    render(
      <TestWrapper>
        <ReportCard />
      </TestWrapper>,
    );

    await waitFor(() =>
      expect(
        screen.getByText(/FLN রুব্রিক দক্ষতা বিস্তারিত প্রতিবেদন/),
      ).toBeInTheDocument(),
    );
    await waitFor(() => {
      expect(screen.getByText("২৪ (৪৮%)")).toBeInTheDocument();
      expect(screen.getByText("৭ (৭০%)")).toBeInTheDocument();
    });
  });

  it("renders dynamic scale legend, unified head/class teacher names, annual subject marks, and visible-only print preflight", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();
    await db.school.put({
      id: "school",
      name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      village: "",
      postOffice: "",
      upazila: "",
      district: "",
      principalName: "জনাব প্রধান শিক্ষক",
      classTeacherName: "মিসেস শ্রেণি শিক্ষক",
    });
    // Student 1_1 has full term1 + term2 + FLN so visible preflight passes, while 1_2 has missing marks
    await db.students.bulkPut([
      {
        schoolId: "school",
        id: "1_1",
        classId: 1,
        roll: 1,
        name: "শিক্ষার্থী এক",
        marks: { বাংলা: 40, English: 40 },
        termMarks: {
          term1: { বাংলা: 40, English: 40 },
          term2: { বাংলা: 50, English: 50 },
        },
        attendance: 90,
      },
      {
        schoolId: "school",
        id: "1_2",
        classId: 1,
        roll: 2,
        name: "শিক্ষার্থী দুই",
        marks: {},
      },
    ]);
    await db.flnPhases.bulkPut([
      {
        id: "1_1_baseline_bangla",
        schoolId: "school",
        studentId: "1_1",
        classId: 1,
        roll: 1,
        phase: "baseline",
        subject: "bangla",
        scores: { bn_1: 20 },
      },
      {
        id: "1_1_baseline_math",
        schoolId: "school",
        studentId: "1_1",
        classId: 1,
        roll: 1,
        phase: "baseline",
        subject: "math",
        scores: { math_1: 8 },
      },
      {
        id: "1_1_baseline_english",
        schoolId: "school",
        studentId: "1_1",
        classId: 1,
        roll: 1,
        phase: "baseline",
        subject: "english",
        scores: { eng_1: 15 },
      },
    ]);
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});

    render(
      <TestWrapper>
        <ReportCard />
      </TestWrapper>,
    );

    await waitFor(() =>
      expect(screen.getAllByText("শিক্ষার্থী এক").length).toBeGreaterThan(0),
    );
    await screen.findByText("২০ (৪০%)");

    // Unified signature fallback reads principalName and classTeacherName
    expect(screen.getAllByText("জনাব প্রধান শিক্ষক").length).toBeGreaterThan(0);
    expect(screen.getAllByText("মিসেস শ্রেণি শিক্ষক").length).toBeGreaterThan(0);

    // Official NCTB 2026 4-tier grading legend (A/B/C/D) renders cleanly
    expect(screen.getByText("৮০–১০০%:")).toBeInTheDocument();
    expect(screen.getByText("A (অতি উত্তম)")).toBeInTheDocument();

    // Single-student print succeeds even though classmate 1_2 is incomplete
    fireEvent.click(screen.getByRole("button", { name: /প্রিন্ট করুন/ }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    // Annual mode shows weighted per-subject annual value ((40*34 + 50*33)/67 = 44.9) and real total in WhatsApp
    fireEvent.click(screen.getByRole("button", { name: /বার্ষিক/ }));
    await waitFor(() => {
      expect(screen.getAllByText(/44\.9|৪৪\.৯/).length).toBeGreaterThan(0);
    });

    fireEvent.click(
      screen.getByRole("button", { name: /অভিভাবক বার্তা \(WhatsApp\)/ }),
    );
    const waTextarea = await screen.findByLabelText(
      "সম্পাদনাযোগ্য WhatsApp বার্তা প্রিভিউ",
    );
    // Annual weighted total = round(90/100 * 100) = 90 (নব্বই = ৯০), NOT 89.9/weightedAvgPct
    expect((waTextarea as HTMLTextAreaElement).value).toContain("মোট নম্বর: ৯০");
  });
});
