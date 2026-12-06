import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AttendanceTrendWidget } from "./AttendanceTrendWidget";
import { deriveActorFromVerifiedUser } from "../../auth/policy";
import { db } from "../../db/schema";
import type { AttendanceRecord, ClassConfig, Student } from "../../types";

const TEST_TEACHER_ACTOR = deriveActorFromVerifiedUser({
  id: "teacher-1",
  role: "teacher",
  approved: true,
  schoolId: "school",
  assignedClassIds: [1],
});

const CLASSES: ClassConfig[] = [
  { id: 1, schoolId: "school", name: "প্রথম", subjects: [] },
];

const STUDENTS: Student[] = [
  {
    id: "1_1",
    schoolId: "school",
    classId: 1,
    roll: 1,
    name: "মেঘনা",
    marks: {},
  },
  {
    id: "1_2",
    schoolId: "school",
    classId: 1,
    roll: 2,
    name: "তানভীর",
    marks: {},
    attendance: 92,
  },
];

describe("AttendanceTrendWidget", () => {
  beforeEach(async () => {
    await db.students.clear();
    await db.attendance.clear();
    await db.students.bulkPut(STUDENTS);
  });

  afterEach(() => {
    cleanup();
  });

  it("derives attendance via computeStudentAttendanceRate and renders '—' when null", () => {
    const records: AttendanceRecord[] = [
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
    ];

    render(
      <MemoryRouter>
        <AttendanceTrendWidget
          students={STUDENTS}
          classes={CLASSES}
          attendanceRecords={records}
        />
      </MemoryRouter>,
    );

    const select = screen.getByLabelText("উপস্থিতি আপডেট শিক্ষার্থী");
    expect(select).toHaveTextContent("মেঘনা (৫০%)");
    expect(select).toHaveTextContent("তানভীর (৯২%)");
  });

  it("shows '—' when no attendance exists and updates manual percentage cleanly", async () => {
    render(
      <MemoryRouter>
        <AttendanceTrendWidget
          students={STUDENTS.slice(0, 1)}
          classes={CLASSES}
          attendanceRecords={[]}
          actor={TEST_TEACHER_ACTOR}
        />
      </MemoryRouter>,
    );

    expect(screen.getByLabelText("উপস্থিতি আপডেট শিক্ষার্থী")).toHaveTextContent(
      "মেঘনা (—)",
    );

    fireEvent.change(screen.getByLabelText("উপস্থিতির হার শতাংশ"), {
      target: { value: "88" },
    });
    fireEvent.click(screen.getByRole("button", { name: "আপডেট" }));

    await waitFor(async () => {
      const updated = await db.students.get("1_1");
      expect(updated?.attendance).toBe(88);
    });
  });
});
