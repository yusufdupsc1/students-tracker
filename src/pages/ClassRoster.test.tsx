import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  waitFor,
  cleanup,
  fireEvent,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ClassRoster from "./ClassRoster";
import { db } from "../db/schema";
import { DEFAULT_CLASSES, DEFAULT_GRADING_SCALE } from "../db/seed";
import { AuthProvider } from "../contexts/AuthContext";
import { ProtectedRoute } from "../components/organisms/ProtectedRoute";
import { setStoredSession } from "../lib/localAuth";
import { ToastProvider } from "../contexts/ToastContext";

describe("ClassRoster responsive tabs and toolbar", () => {
  beforeEach(async () => {
    localStorage.clear();
    await db.classes.clear();
    await db.gradingScale.clear();
    await db.students.clear();
    await db.mtrRecords.clear();
    await db.flnPhases.clear();
    await db.attendance.clear();
    await db.snapshots.clear();
    await db.users.clear();
    await db.classes.bulkPut(DEFAULT_CLASSES);
    await db.gradingScale.bulkPut(DEFAULT_GRADING_SCALE);
    await db.users.put({
      id: "head-1",
      email: "head@school.local",
      fullName: "প্রধান শিক্ষক",
      passwordHash: "pbkdf2$v2$210000$00$00",
      role: "head_teacher",
      approved: true,
      assignedClassIds: "all",
      schoolId: "school",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    setStoredSession({
      id: "head-1",
      email: "head@school.local",
      lastAuth: new Date().toISOString(),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("uses flex-wrap with min-w-fit and max-w-full on term/class tabs and toolbar buttons so labels never overlap", async () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <ToastProvider>
            <ProtectedRoute>
              <ClassRoster />
            </ProtectedRoute>
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByText("বার্ষিক সমন্বিত সারাংশ")).toBeInTheDocument(),
    );

    const termLabels = [
      "১ম প্রান্তিক",
      "২য় প্রান্তিক",
      "৩য় প্রান্তিক",
      "বার্ষিক সমন্বিত সারাংশ",
    ];
    for (const label of termLabels) {
      const btn = screen.getByRole("button", { name: label });
      expect(btn.className).toContain("min-w-fit");
      expect(btn.className).toContain("max-w-full");
      expect(btn.className).toContain("whitespace-nowrap");
      expect(btn.parentElement?.className).toContain("flex-wrap");
    }

    const toolbarBtns = [
      "নতুন শিক্ষার্থী",
      "সম্পাদনা মোড",
      "গত প্রান্তিক থেকে কপি",
      "অনুপস্থিত = খালি",
    ];
    for (const label of toolbarBtns) {
      const btn = screen.getByRole("button", { name: label });
      expect(btn.className).toContain("min-w-fit");
      expect(btn.className).toContain("max-w-full");
      expect(btn.parentElement?.className).toContain("flex-wrap");
    }
  });

  it("keeps base min-width-0 rules inside @layer base in index.css so utility min-w-fit is never overridden", () => {
    const css = fs.readFileSync(
      path.resolve(__dirname, "../index.css"),
      "utf-8",
    );
    expect(css).toMatch(
      /@layer base\s*\{[\s\S]*?\.inline-flex[\s\S]*?min-width:\s*0/,
    );
    expect(css).not.toMatch(/^\.w-full\s*\{/m);
    expect(css).not.toMatch(/^\.flex-1\s*\{/m);
  });

  it("delete-then-reuse-roll cascades deletion to mtrRecords, flnPhases, and attendance so a new student inherits nothing", async () => {
    await db.students.put({
      id: "1_1",
      schoolId: "school",
      classId: 1,
      roll: 1,
      name: "পুরোনো শিক্ষার্থী",
      marks: { বাংলা: 40 },
    });
    await db.mtrRecords.put({
      id: "1_1",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      banglaReading: "yes",
      mathFourRules: "yes",
      englishReading: "yes",
    });
    await db.flnPhases.put({
      id: "1_1_baseline_bangla",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      subject: "bangla",
      scores: { bn_1: 9 },
    });
    await db.attendance.put({
      id: "1_1_2026-03-10",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      date: "2026-03-10",
      status: "present",
      updatedAt: "2026-03-10T08:00:00.000Z",
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <ToastProvider>
            <ProtectedRoute>
              <ClassRoster />
            </ProtectedRoute>
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    const deleteButtons = await screen.findAllByRole(
      "button",
      { name: "মুছুন" },
      { timeout: 3000 },
    );
    const firstDeleteBtn = deleteButtons[0];
    if (!firstDeleteBtn) throw new Error("Expected delete button");
    fireEvent.click(firstDeleteBtn);
    const confirmDeleteBtn = await screen.findByRole("button", {
      name: "মুছে ফেলুন",
    });
    fireEvent.click(confirmDeleteBtn);

    await waitFor(async () => {
      expect(await db.students.get("1_1")).toBeUndefined();
    });

    // All dependent records must be deleted in cascade
    expect(await db.mtrRecords.where("studentId").equals("1_1").count()).toBe(
      0,
    );
    expect(await db.flnPhases.where("studentId").equals("1_1").count()).toBe(0);
    expect(await db.attendance.where("studentId").equals("1_1").count()).toBe(
      0,
    );

    // Reusing Roll 1 in Class 1 must not inherit prior records
    await db.students.put({
      id: "1_1",
      schoolId: "school",
      classId: 1,
      roll: 1,
      name: "নতুন শিক্ষার্থী",
      marks: {},
    });
    expect(await db.flnPhases.where("studentId").equals("1_1").count()).toBe(0);
    expect(await db.attendance.where("studentId").equals("1_1").count()).toBe(
      0,
    );
    expect(await db.mtrRecords.where("studentId").equals("1_1").count()).toBe(
      0,
    );
  });

  it("validates localized Bengali digits and shows field-level error on invalid subject mark", async () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <ToastProvider>
            <ProtectedRoute>
              <ClassRoster />
            </ProtectedRoute>
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    const addBtn = await screen.findByRole("button", { name: "নতুন শিক্ষার্থী" });
    fireEvent.click(addBtn);

    const rollInput = await screen.findByPlaceholderText("যেমন: ১");
    const nameInput = screen.getByPlaceholderText("যেমন: মোঃ রহিম হাসান");
    const banglaInput = screen.getByLabelText(/বাংলা প্রাপ্ত নম্বর/);

    fireEvent.change(rollInput, { target: { value: "২" } });
    fireEvent.change(nameInput, { target: { value: "রাফি" } });
    fireEvent.change(banglaInput, { target: { value: "abc" } });

    // Field-level error must be visible cleanly on invalid input and save must block
    expect(await screen.findByText(/সঠিক সংখ্যা দিন/)).toBeInTheDocument();

    const saveBtn = screen.getByRole("button", { name: /সংরক্ষণ/ });
    fireEvent.click(saveBtn);
    expect(
      await db.students
        .where("[schoolId+classId+roll]")
        .equals(["school", 1, 2])
        .first(),
    ).toBeUndefined();

    // Entering valid Bengali numeral saves properly after in-flight validation settles
    await waitFor(() => expect(saveBtn).not.toBeDisabled());
    fireEvent.change(banglaInput, { target: { value: "৪২" } });
    fireEvent.click(saveBtn);

    await waitFor(
      async () => {
        const saved = await db.students
          .where("[schoolId+classId+roll]")
          .equals(["school", 1, 2])
          .first();
        expect(saved?.name).toBe("রাফি");
        expect(saved?.marks["বাংলা"]).toBe(42);
      },
      { timeout: 3000 },
    );
  });
});
