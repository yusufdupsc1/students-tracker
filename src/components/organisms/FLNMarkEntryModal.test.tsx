import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { FLNMarkEntryModal } from "./FLNMarkEntryModal";
import { deriveActorFromVerifiedUser } from "../../auth/policy";
import { ToastProvider } from "../../contexts/ToastContext";
import { db } from "../../db/schema";
import type { ClassConfig, Student } from "../../types";

const TEST_TEACHER_ACTOR = deriveActorFromVerifiedUser({
  id: "teacher-1",
  role: "teacher",
  approved: true,
  schoolId: "school",
  assignedClassIds: [1],
});

const CLASSES: ClassConfig[] = [
  {
    id: 1,
    schoolId: "school",
    name: "প্রথম",
    subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
  },
];

const STUDENTS: Student[] = [
  {
    id: "1_1",
    schoolId: "school",
    classId: 1,
    roll: 1,
    name: "মেঘনা",
    marks: { বাংলা: 35 },
  },
];

describe("FLNMarkEntryModal", () => {
  beforeEach(async () => {
    await db.students.clear();
    await db.flnPhases.clear();
    await db.students.bulkPut(STUDENTS);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("saves updated scholastic marks to IndexedDB", async () => {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <ToastProvider>
          <FLNMarkEntryModal
            initialClassId={1}
            initialStudentId="1_1"
            classes={CLASSES}
            students={STUDENTS}
            onClose={onClose}
            actor={TEST_TEACHER_ACTOR}
          />
        </ToastProvider>
      </MemoryRouter>,
    );

    const markInput = screen.getByLabelText("বাংলা নম্বর");
    fireEvent.change(markInput, { target: { value: "44" } });

    const form = markInput.closest("form")!;
    fireEvent.submit(form);

    await waitFor(async () => {
      const saved = await db.students.get("1_1");
      expect(saved?.termMarks?.term1?.["বাংলা"]).toBe(44);
    });
  });

  it("switches to FLN rubric mode and persists rubric skill score", async () => {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <ToastProvider>
          <FLNMarkEntryModal
            initialClassId={1}
            initialStudentId="1_1"
            classes={CLASSES}
            students={STUDENTS}
            onClose={onClose}
            actor={TEST_TEACHER_ACTOR}
          />
        </ToastProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /FLN রুব্রিক/ }));

    const skillInput = await screen.findByLabelText("বর্ণ-ধ্বনি শনাক্তকরণ");
    fireEvent.change(skillInput, { target: { value: "25" } });

    const form = skillInput.closest("form")!;
    fireEvent.submit(form);

    await waitFor(async () => {
      const rec = await db.flnPhases
        .where("[schoolId+studentId+phase+subject]")
        .equals(["school", "1_1", "baseline", "bangla"])
        .first();
      expect(rec).toBeDefined();
    });
  });
});
