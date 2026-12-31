import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import FLNCommandCenter from "./FLNCommandCenter";
import ReportCard from "./ReportCard";
import type {
  ClassConfig,
  FLNPhaseRecord,
  GradingScaleRow,
  School,
  Student,
} from "../types";

const SCHOOL: School = {
  id: "school",
  name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
  village: "বেজখণ্ড",
  postOffice: "",
  upazila: "",
  district: "",
};

const CLASS_CFG: ClassConfig = {
  id: 1,
  schoolId: "school",
  name: "প্রথম",
  subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
};

const SCALE: GradingScaleRow[] = [
  { schoolId: "school", minPercent: 0, gpa: 0, grade: "F", remark: "চেষ্টা" },
  {
    schoolId: "school",
    minPercent: 80,
    gpa: 5,
    grade: "A+",
    remark: "অসাধারণ",
  },
];

const STUDENT: Student = {
  id: "1_1",
  schoolId: "school",
  classId: 1,
  roll: 1,
  name: "তানভীর হাসান",
  marks: { বাংলা: 44 },
  termMarks: { term1: { বাংলা: 44 } },
  attendance: 92,
};

const FLN_REC: FLNPhaseRecord = {
  id: "1_1_baseline_bangla",
  schoolId: "school",
  studentId: "1_1",
  classId: 1,
  roll: 1,
  phase: "baseline",
  subject: "bangla",
  scores: { bn_1: 27 },
};

vi.mock("../hooks/useFlnCockpitData", () => ({
  useFlnCockpitData: () => ({
    loading: false,
    activeSchoolId: "school",
    classes: [CLASS_CFG],
    students: [STUDENT],
    flnRecords: [FLN_REC],
    selectedClassId: 1,
    setSelectedClassId: vi.fn(),
    coverage: { evaluatedStudents: 1, avgScorePct: 90, atRiskStudents: 0 },
    classProgress: [
      { id: 1, name: "প্রথম", total: 1, baseline: 1, midline: 0, endline: 0 },
    ],
  }),
}));

vi.mock("../hooks/useReportCardData", () => ({
  useReportCardData: () => ({
    loading: false,
    allClasses: [CLASS_CFG],
    classConfig: CLASS_CFG,
    students: [STUDENT],
    sorted: [STUDENT],
    scale: SCALE,
    school: SCHOOL,
    flnRecords: [FLN_REC],
    attendanceRecords: [],
    ranks: { "1_1": 1 },
    classId: 1,
    setClassId: vi.fn(),
    studentId: "1_1",
    setStudentId: vi.fn(),
    setRoll: vi.fn(),
    batch: false,
    setBatch: vi.fn(),
    term: "term1" as const,
    setTerm: vi.fn(),
    selected: STUDENT,
    targets: [STUDENT],
    batchIncomplete: [],
    getPreflightIncomplete: () => [],
    buildGuardianWhatsAppDraft: () => "mock message",
  }),
}));

describe("Refactored composited pages with mocked data hooks", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders FLNCommandCenter purely from mocked useFlnCockpitData", () => {
    render(
      <MemoryRouter>
        <FLNCommandCenter />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { name: "FLN ককপিট" }),
    ).toBeInTheDocument();
    expect(screen.getByText("১/১")).toBeInTheDocument();
    expect(screen.getByText("৯০%")).toBeInTheDocument();
  });

  it("renders ReportCard purely from mocked useReportCardData", () => {
    render(
      <MemoryRouter>
        <ReportCard />
      </MemoryRouter>,
    );
    expect(screen.getByText(/ফলাফল কার্ড/)).toBeInTheDocument();
    expect(screen.getAllByText(/তানভীর হাসান/).length).toBeGreaterThan(0);
    expect(screen.getByText("৯০%")).toBeInTheDocument();
    expect(screen.getByText("(২৭/৩০ দিন)")).toBeInTheDocument();
  });
});
