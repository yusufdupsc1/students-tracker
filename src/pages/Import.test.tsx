import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Import from "./Import";
import { ToastProvider } from "../contexts/ToastContext";
import { db } from "../db/schema";
import * as AuthContextModule from "../contexts/AuthContext";
import { deriveActorFromVerifiedUser } from "../auth/policy";
import type { LocalProfile } from "../types";

const PROFILE: LocalProfile = {
  id: "u1",
  email: "admin@school.edu.bd",
  full_name: "প্রধান শিক্ষক",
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

describe("Import page", () => {
  beforeEach(async () => {
    await db.school.clear();
    await db.classes.clear();
    await db.students.clear();
    await db.gradingScale.clear();
    await db.snapshots.clear();
    await db.mtrRecords.clear();
    await db.flnPhases.clear();
    await db.attendance.clear();

    await db.school.put(PROFILE.school);
    await db.classes.put({
      schoolId: "school",
      id: 1,
      name: "প্রথম",
      subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
    });

    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      user: { id: "u1", email: PROFILE.email },
      profile: PROFILE,
      actor: deriveActorFromVerifiedUser(PROFILE),
      loading: false,
      dbInitError: null,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
      changePassword: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows error when uploaded file exceeds 10MB limit", async () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <Import />
        </ToastProvider>
      </MemoryRouter>,
    );

    const fileInput = screen.getByLabelText(
      "ইমপোর্ট করার জন্য স্প্রেডশিট বা ডেটা ফাইল নির্বাচন করুন",
    ) as HTMLInputElement;

    const oversizedFile = new File(["x"], "huge.csv", { type: "text/csv" });
    Object.defineProperty(oversizedFile, "size", { value: 11 * 1024 * 1024 });

    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });

    await waitFor(() => {
      expect(screen.getByText(/১০ MB-এর বেশি/)).toBeInTheDocument();
    });
  });

  it("validates CSV preview diff and commits validated import transaction", async () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <Import />
        </ToastProvider>
      </MemoryRouter>,
    );

    const fileInput = screen.getByLabelText(
      "ইমপোর্ট করার জন্য স্প্রেডশিট বা ডেটা ফাইল নির্বাচন করুন",
    ) as HTMLInputElement;

    const csvText =
      "classId,roll,name,বাংলা\n1,1,আয়েশা আক্তার,46\n1,2,রফিকুল ইসলাম,38\n";
    const file = new File([csvText], "students.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", {
      value: async () => csvText,
    });

    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText(/students\.csv/)).toBeInTheDocument();
    });

    const commitBtn = await screen.findByRole("button", {
      name: /সব ডেটা প্রতিস্থাপন করুন/,
    });
    fireEvent.click(commitBtn);
    const confirmCommitBtn = await screen.findByRole("button", {
      name: "নিশ্চিত করুন",
    });
    fireEvent.click(confirmCommitBtn);

    await waitFor(async () => {
      const students = await db.students.toArray();
      expect(students.length).toBe(2);
    });
  });
});
