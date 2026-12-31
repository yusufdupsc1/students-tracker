import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type {
  ClassConfig,
  FLNPhaseRecord,
  GradingScaleRow,
  School,
  Student,
} from "../../types";
import { FlnCockpitHero } from "./FlnCockpitHero";
import { FlnPhaseProgressList } from "./FlnPhaseProgressList";
import { FlnSummaryStrip } from "./FlnSummaryStrip";
import { PrintPreflightModal } from "./PrintPreflightModal";
import { ReportCardSheet } from "./ReportCardSheet";
import { ReportCardToolbar } from "./ReportCardToolbar";
import { WhatsAppShareModal } from "./WhatsAppShareModal";

const SCHOOL: School = {
  id: "school",
  name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
  village: "বেজখণ্ড",
  postOffice: "",
  upazila: "",
  district: "",
  classTeacherName: "মিসেস রুমানা",
  headTeacherName: "জনাব কামাল",
};

const CLASS_CFG: ClassConfig = {
  id: 1,
  schoolId: "school",
  name: "প্রথম",
  subjects: [
    { id: "bn", name: "বাংলা", fullMarks: 50 },
    { id: "en", name: "English", fullMarks: 50 },
  ],
};

const SCALE: GradingScaleRow[] = [
  {
    schoolId: "school",
    minPercent: 0,
    gpa: 0,
    grade: "F",
    remark: "চেষ্টা প্রয়োজন",
  },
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
  name: "মেঘনা আক্তার",
  phone: "01712345678",
  marks: { বাংলা: 45, English: 44 },
  termMarks: { term1: { বাংলা: 45, English: 44 } },
  attendance: 95,
};

const FLN_RECORDS: FLNPhaseRecord[] = [
  {
    id: "1_1_baseline_bangla",
    schoolId: "school",
    studentId: "1_1",
    classId: 1,
    roll: 1,
    phase: "baseline",
    subject: "bangla",
    scores: { bn_1: 24 },
  },
];

describe("Extracted FLN Cockpit & ReportCard organisms (mocked props/hooks)", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders FlnCockpitHero, FlnSummaryStrip, and FlnPhaseProgressList without Dexie", () => {
    const onSelectClass = vi.fn();
    render(
      <MemoryRouter>
        <FlnCockpitHero classId={1} />
        <FlnSummaryStrip
          coverage={{
            evaluatedStudents: 1,
            avgScorePct: 80,
            atRiskStudents: 0,
          }}
          totalStudents={2}
        />
        <FlnPhaseProgressList
          classProgress={[
            {
              id: 1,
              name: "প্রথম",
              total: 2,
              baseline: 1,
              midline: 0,
              endline: 0,
            },
          ]}
          selectedClassId={1}
          onSelectClass={onSelectClass}
        />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: "FLN ককপিট" }),
    ).toBeInTheDocument();
    expect(screen.getByText("১/২")).toBeInTheDocument();
    expect(screen.getByText("বেইজলাইন ১/২")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /প্রথম শ্রেণি/ }));
    expect(onSelectClass).toHaveBeenCalledWith(1);
  });

  it("renders ReportCardToolbar, ReportCardSheet, WhatsAppShareModal, and PrintPreflightModal cleanly", () => {
    const onPrint = vi.fn();
    const onOpenWa = vi.fn();
    const onPrintAnyway = vi.fn();
    const waRef = createRef<HTMLButtonElement>();
    const smsRef = createRef<HTMLButtonElement>();

    render(
      <MemoryRouter>
        <ReportCardToolbar
          allClasses={[CLASS_CFG]}
          classId={1}
          onClassChange={vi.fn()}
          sortedStudents={[STUDENT]}
          selectedStudent={STUDENT}
          onStudentChange={vi.fn()}
          term="term1"
          onTermChange={vi.fn()}
          batch={false}
          onBatchChange={vi.fn()}
          batchIncompleteCount={0}
          targetsCount={1}
          printInFlight={false}
          onPrint={onPrint}
          waTriggerRef={waRef}
          onOpenWhatsApp={onOpenWa}
          smsTriggerRef={smsRef}
          onOpenSms={vi.fn()}
        />
        <ReportCardSheet
          student={STUDENT}
          classConfig={CLASS_CFG}
          scale={SCALE}
          school={SCHOOL}
          flnRecords={FLN_RECORDS}
          attendanceRecords={[]}
          rank={1}
          term="term1"
        />
        <WhatsAppShareModal
          isOpen
          student={STUDENT}
          initialMessage="মোট নম্বর: ৮৯"
          onClose={vi.fn()}
        />
        <PrintPreflightModal
          items={[{ id: "1_2", roll: 2, name: "রিয়া", missing: ["বাংলা"] }]}
          printInFlight={false}
          onCancel={vi.fn()}
          onPrintAnyway={onPrintAnyway}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText(/ফলাফল কার্ড/)).toBeInTheDocument();
    expect(screen.getByText(/৮০%/)).toBeInTheDocument();
    expect(screen.getByText(/২৪\/৩০ দিন/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "প্রিন্ট করুন" }));
    expect(onPrint).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /তবুও প্রিন্ট করুন/ }));
    expect(onPrintAnyway).toHaveBeenCalledTimes(1);
  });
});
