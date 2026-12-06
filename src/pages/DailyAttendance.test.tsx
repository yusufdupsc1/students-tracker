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
import DailyAttendance from "./DailyAttendance";
import { AuthProvider } from "../contexts/AuthContext";
import { ToastProvider } from "../contexts/ToastContext";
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

describe("DailyAttendance page", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    loadProfileMock.mockResolvedValue(PROFILE);
    getStoredSessionMock.mockReturnValue({
      id: "u1",
      email: PROFILE.email,
      lastAuth: new Date().toISOString(),
    });
    await db.school.clear();
    await db.classes.clear();
    await db.students.clear();
    await db.attendance.clear();

    await db.school.put({
      id: "school",
      name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      village: "",
      postOffice: "",
      upazila: "",
      district: "",
    });
    await db.classes.put({
      schoolId: "school",
      id: 1,
      name: "প্রথম",
      subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
    });
    await db.students.bulkPut([
      {
        schoolId: "school",
        id: "1_1",
        classId: 1,
        roll: 1,
        name: "মেঘনা",
        marks: { বাংলা: 45 },
      },
      {
        schoolId: "school",
        id: "1_2",
        classId: 1,
        roll: 2,
        name: "রিয়া",
        marks: { বাংলা: 40 },
      },
    ]);
  });

  afterEach(() => {
    cleanup();
  });

  it("renders attendance register and saves daily statuses live to IndexedDB", async () => {
    render(
      <MemoryRouter initialEntries={["/app/attendance"]}>
        <AuthProvider>
          <ToastProvider>
            <DailyAttendance />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "দৈনিক উপস্থিতি" }),
    ).toBeInTheDocument();

    const attSection = await screen.findByRole("region", {
      name: "দৈনিক উপস্থিতি",
    });

    await waitFor(() =>
      expect(within(attSection).getByText("মেঘনা")).toBeInTheDocument(),
    );

    const meghnaGroup = within(attSection).getByRole("group", {
      name: "মেঘনা উপস্থিতি",
    });
    const riyaGroup = within(attSection).getByRole("group", {
      name: "রিয়া উপস্থিতি",
    });

    expect(
      within(meghnaGroup).getByRole("button", { name: "উপস্থিত" }),
    ).toBeInTheDocument();
    expect(
      within(meghnaGroup).getByRole("button", { name: "অনুপস্থিত" }),
    ).toBeInTheDocument();
    expect(
      within(meghnaGroup).getByRole("button", { name: "ছুটি" }),
    ).toBeInTheDocument();

    fireEvent.click(
      within(meghnaGroup).getByRole("button", { name: "উপস্থিত" }),
    );
    fireEvent.click(within(riyaGroup).getByRole("button", { name: "অনুপস্থিত" }));
    fireEvent.click(
      within(attSection).getByRole("button", { name: /সংরক্ষণ করুন/ }),
    );

    await waitFor(async () => {
      const saved = await db.attendance.toArray();
      expect(saved).toHaveLength(2);
      const meghna = await db.students.get("1_1");
      const riya = await db.students.get("1_2");
      expect(meghna?.attendance).toBe(100);
      expect(riya?.attendance).toBe(0);
    });
  });
});
