import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { FLN10SkillEntryPanel } from "./FLN10SkillEntryPanel";
import { deriveActorFromVerifiedUser } from "../../auth/policy";
import { db } from "../../db/schema";
import { getFLSkills } from "../../lib/flnSkills";
import type { ClassConfig, FLNPhaseRecord, Student } from "../../types";

const TEST_TEACHER_ACTOR = deriveActorFromVerifiedUser({
  id: "teacher-1",
  role: "teacher",
  approved: true,
  schoolId: "school",
  assignedClassIds: [1, 2],
});

const CLASSES: ClassConfig[] = [
  { id: 1, schoolId: "school", name: "প্রথম", subjects: [] },
];

function makeManyStudents(count: number): Student[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `1_${idx + 1}`,
    schoolId: "school",
    classId: 1,
    roll: idx + 1,
    name: `শিক্ষার্থী ${idx + 1}`,
    marks: {},
  }));
}

describe("FLN10SkillEntryPanel performance and persistence", () => {
  beforeEach(async () => {
    await db.flnPhases.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("handles rapid multi-keystroke typing across a 50-student 10-skill matrix with bounded latency", async () => {
    const students = makeManyStudents(50);
    const flnRecords: FLNPhaseRecord[] = [];
    const skillKeys = getFLSkills("bangla").map((s) => s.key);

    render(
      <MemoryRouter>
        <FLN10SkillEntryPanel
          classId={1}
          onClassChange={vi.fn()}
          subject="bangla"
          onSubjectChange={vi.fn()}
          phase="baseline"
          onPhaseChange={vi.fn()}
          selectedSkillKeys={skillKeys}
          onSelectedSkillKeysChange={vi.fn()}
          classes={CLASSES}
          students={students}
          flnRecords={flnRecords}
          actor={TEST_TEACHER_ACTOR}
        />
      </MemoryRouter>,
    );

    const inputs = screen.getAllByLabelText(/শিক্ষার্থী 1 — /);
    const targetInput = inputs[0] as HTMLInputElement;

    const start = performance.now();
    for (let i = 1; i <= 20; i++) {
      fireEvent.change(targetInput, { target: { value: String(i) } });
    }
    const elapsedMs = performance.now() - start;

    // 20 rapid edits on a 500-input grid must stay responsive even in jsdom
    expect(elapsedMs).toBeLessThan(2000);
    expect(targetInput).toBeDefined();

    fireEvent.blur(targetInput);
    await waitFor(async () => {
      const saved = await db.flnPhases
        .where("[schoolId+studentId+phase+subject]")
        .equals(["school", "1_1", "baseline", "bangla"])
        .first();
      expect(saved?.scores?.bn_1).toBe(20);
    });
  });

  it("flushes pending edits when classId prop changes externally before debounce expires", async () => {
    const classes: ClassConfig[] = [
      { id: 1, schoolId: "school", name: "প্রথম", subjects: [] },
      { id: 2, schoolId: "school", name: "দ্বিতীয়", subjects: [] },
    ];
    const students: Student[] = [
      ...makeManyStudents(1),
      {
        id: "2_1",
        schoolId: "school",
        classId: 2,
        roll: 1,
        name: "দ্বিতীয় ছাত্র ১",
        marks: {},
      },
    ];
    const skillKeys = getFLSkills("bangla").map((s) => s.key);

    const { rerender } = render(
      <MemoryRouter>
        <FLN10SkillEntryPanel
          classId={1}
          onClassChange={vi.fn()}
          subject="bangla"
          onSubjectChange={vi.fn()}
          phase="baseline"
          onPhaseChange={vi.fn()}
          selectedSkillKeys={skillKeys}
          onSelectedSkillKeysChange={vi.fn()}
          classes={classes}
          students={students}
          flnRecords={[]}
          actor={TEST_TEACHER_ACTOR}
        />
      </MemoryRouter>,
    );

    const inputs = screen.getAllByLabelText(/শিক্ষার্থী 1 — /);
    const firstInput = inputs[0];
    if (!firstInput) throw new Error("Expected skill input");
    fireEvent.change(firstInput, { target: { value: "18" } });

    rerender(
      <MemoryRouter>
        <FLN10SkillEntryPanel
          classId={2}
          onClassChange={vi.fn()}
          subject="bangla"
          onSubjectChange={vi.fn()}
          phase="baseline"
          onPhaseChange={vi.fn()}
          selectedSkillKeys={skillKeys}
          onSelectedSkillKeysChange={vi.fn()}
          classes={classes}
          students={students}
          flnRecords={[]}
          actor={TEST_TEACHER_ACTOR}
        />
      </MemoryRouter>,
    );

    await waitFor(async () => {
      const saved = await db.flnPhases
        .where("[schoolId+studentId+phase+subject]")
        .equals(["school", "1_1", "baseline", "bangla"])
        .first();
      expect(saved?.scores?.bn_1).toBe(18);
    });
  });

  it("clears a saved FLN cell, warns on beforeunload while dirty, and persists null cleanly", async () => {
    const students = makeManyStudents(1);
    const skillKeys = getFLSkills("bangla").map((s) => s.key);
    const existing: FLNPhaseRecord = {
      id: "1_1_baseline_bangla",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      subject: "bangla",
      scores: { bn_1: 20, bn_2: 8 },
      updatedAt: "2026-11-29T00:00:00.000Z",
    };
    await db.flnPhases.put(existing);

    render(
      <MemoryRouter>
        <FLN10SkillEntryPanel
          classId={1}
          onClassChange={vi.fn()}
          subject="bangla"
          onSubjectChange={vi.fn()}
          phase="baseline"
          onPhaseChange={vi.fn()}
          selectedSkillKeys={skillKeys}
          onSelectedSkillKeysChange={vi.fn()}
          classes={CLASSES}
          students={students}
          flnRecords={[existing]}
          actor={TEST_TEACHER_ACTOR}
        />
      </MemoryRouter>,
    );

    const inputs = screen.getAllByLabelText(/শিক্ষার্থী 1 — /);
    const targetInput = inputs[0] as HTMLInputElement;
    await waitFor(() => {
      expect(targetInput.value).toBe("20");
    });

    fireEvent.change(targetInput, { target: { value: "" } });

    const unloadDirtyEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unloadDirtyEvent);
    expect(unloadDirtyEvent.defaultPrevented).toBe(true);

    fireEvent.blur(targetInput);
    await waitFor(async () => {
      const saved = await db.flnPhases.get("1_1_baseline_bangla");
      expect(saved?.scores?.bn_1).toBeNull();
      expect(saved?.scores?.bn_2).toBe(8);
    });
    expect(targetInput.value).toBe("");

    const unloadCleanEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unloadCleanEvent);
    expect(unloadCleanEvent.defaultPrevented).toBe(false);
  });

  it("flushes pending FLN score immediately on unmount", async () => {
    const students = makeManyStudents(1);
    const skillKeys = getFLSkills("bangla").map((s) => s.key);

    const { unmount } = render(
      <MemoryRouter>
        <FLN10SkillEntryPanel
          classId={1}
          onClassChange={vi.fn()}
          subject="bangla"
          onSubjectChange={vi.fn()}
          phase="baseline"
          onPhaseChange={vi.fn()}
          selectedSkillKeys={skillKeys}
          onSelectedSkillKeysChange={vi.fn()}
          classes={CLASSES}
          students={students}
          flnRecords={[]}
          actor={TEST_TEACHER_ACTOR}
        />
      </MemoryRouter>,
    );

    const inputs = screen.getAllByLabelText(/শিক্ষার্থী 1 — /);
    const firstInput = inputs[0];
    if (!firstInput) throw new Error("Expected skill input");
    fireEvent.change(firstInput, { target: { value: "17" } });
    unmount();

    await waitFor(async () => {
      const saved = await db.flnPhases
        .where("[schoolId+studentId+phase+subject]")
        .equals(["school", "1_1", "baseline", "bangla"])
        .first();
      expect(saved?.scores?.bn_1).toBe(17);
    });
  });
});
