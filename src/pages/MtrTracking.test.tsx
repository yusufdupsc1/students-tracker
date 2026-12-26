import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import MTRTracking from "./MtrTracking";
import { AuthProvider } from "../contexts/AuthContext";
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

const PROFILE: LocalProfile = {
  id: "u1",
  email: "teacher@school.edu.bd",
  full_name: "শিক্ষক",
  role: "admin",
  approved: true,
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

async function seedMtrData() {
  await db.school.put({
    id: "school",
    name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
    village: "",
    postOffice: "",
    upazila: "",
    district: "",
  });
  await db.classes.bulkPut([
    { schoolId: "school", id: 1, name: "প্রথম", subjects: [] },
    { schoolId: "school", id: 2, name: "দ্বিতীয়", subjects: [] },
  ]);
  await db.students.bulkPut([
    {
      schoolId: "school",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "ছাত্র এক",
      marks: {},
    },
    {
      schoolId: "school",
      id: "2_1",
      classId: 2,
      roll: 1,
      name: "ছাত্র দুই",
      marks: {},
    },
  ]);
}

describe("MtrTracking autosave lifecycle", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(localAuth.loadProfileLocal).mockResolvedValue(PROFILE);
    vi.mocked(localAuth.getStoredSession).mockReturnValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      lastAuth: new Date().toISOString(),
    });
    await db.school.clear();
    await db.classes.clear();
    await db.students.clear();
    await db.mtrRecords.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("flushes pending skill updates when rapidly switching class or phase and preserves sibling DB rows", async () => {
    await seedMtrData();
    render(
      <MemoryRouter>
        <AuthProvider>
          <MTRTracking />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/ছাত্র এক/)).toBeInTheDocument();

    // Mark "হ্যাঁ" on banglaReading (first Yes button) then immediately switch to দ্বিতীয় class before debounce expires
    const yesButtons = screen.getAllByRole("button", { name: "হ্যাঁ" });
    const firstYes = yesButtons[0];
    if (!firstYes) throw new Error("Expected Yes button");
    fireEvent.click(firstYes);
    fireEvent.click(screen.getByRole("button", { name: "দ্বিতীয়" }));

    await waitFor(async () => {
      const rec = await db.mtrRecords
        .where("[schoolId+studentId+phase]")
        .equals(["school", "1_1", "baseline"])
        .first();
      expect(rec?.banglaReading).toBe("yes");
    });

    // Mark in Class 2 then immediately switch phase to Endline
    const class2Yes = await screen.findAllByRole("button", { name: "হ্যাঁ" });
    const firstClass2Yes = class2Yes[0];
    if (!firstClass2Yes) throw new Error("Expected class 2 Yes button");
    fireEvent.click(firstClass2Yes);
    fireEvent.click(screen.getByRole("button", { name: /Endline/ }));

    await waitFor(async () => {
      const rec2 = await db.mtrRecords
        .where("[schoolId+studentId+phase]")
        .equals(["school", "2_1", "baseline"])
        .first();
      expect(rec2?.banglaReading).toBe("yes");
    });
  });

  it("flushes pending MTR update immediately on unmount", async () => {
    await seedMtrData();
    const { unmount } = render(
      <MemoryRouter>
        <AuthProvider>
          <MTRTracking />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/ছাত্র এক/)).toBeInTheDocument();
    const noButtons = screen.getAllByRole("button", { name: "না" });
    const firstNo = noButtons[0];
    if (!firstNo) throw new Error("Expected No button");
    fireEvent.click(firstNo);
    unmount();

    await waitFor(async () => {
      const rec = await db.mtrRecords
        .where("[schoolId+studentId+phase]")
        .equals(["school", "1_1", "baseline"])
        .first();
      expect(rec?.banglaReading).toBe("no");
    });
  });

  it("clears an MTR skill back to unassessed, warns on beforeunload while dirty, and persists cleanly", async () => {
    await seedMtrData();
    await db.mtrRecords.put({
      id: "1_1_baseline",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      banglaReading: "yes",
      mathFourRules: "no",
      englishReading: "unassessed",
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <MTRTracking />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/ছাত্র এক/)).toBeInTheDocument();

    const clearButtons = screen.getAllByRole("button", { name: "—" });
    const firstClear = clearButtons[0];
    if (!firstClear) throw new Error("Expected Clear button");
    fireEvent.click(firstClear);

    const dirtyEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirtyEvent);
    expect(dirtyEvent.defaultPrevented).toBe(true);
    expect(screen.getByText(/অপেক্ষমান/)).toBeInTheDocument();

    await waitFor(
      async () => {
        const rec = await db.mtrRecords.get("1_1_baseline");
        expect(rec?.banglaReading).toBe("unassessed");
        expect(rec?.mathFourRules).toBe("no");
      },
      { timeout: 2500 },
    );

    await waitFor(() => {
      expect(screen.getByText("সংরক্ষিত")).toBeInTheDocument();
    });

    const cleanEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanEvent);
    expect(cleanEvent.defaultPrevented).toBe(false);
  });
});
