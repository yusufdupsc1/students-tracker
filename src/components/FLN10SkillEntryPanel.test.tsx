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
import { db } from "../db/schema";
import { getFLSkills } from "../lib/flnSkills";
import type { ClassConfig, FLNPhaseRecord, Student } from "../types";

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
      const saved = await db.flnPhases.get("1_1_baseline_bangla");
      expect(saved?.scores?.bn_1).toBe(20);
    });
  });
});
