import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AdminDashboard from "./AdminDashboard";
import { AuthProvider } from "../contexts/AuthContext";
import type { LocalProfile } from "../types";
import { db } from "../db/schema";
import * as localAuth from "../lib/localAuth";
import * as services from "../services";

vi.mock("../lib/localAuth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/localAuth")>();
  return {
    ...actual,
    loadProfileLocal: vi.fn(),
    getStoredSession: vi.fn(),
    changePassword: vi.fn(),
  };
});

const loadProfileMock = vi.mocked(localAuth.loadProfileLocal);
const getStoredSessionMock = vi.mocked(localAuth.getStoredSession);
const changePasswordMock = vi.mocked(localAuth.changePassword);

const ADMIN_PROFILE: LocalProfile = {
  id: "admin-1",
  email: "admin@school.bd",
  full_name: "প্রধান শিক্ষক",
  role: "admin",
  approved: true,
  school_id: "school",
  school: {
    id: "school",
    name: "বেজখণ্ড বিদ্যালয়",
    village: "",
    postOffice: "",
    upazila: "",
    district: "",
  },
  created_at: "t",
  updated_at: "t",
};

describe("AdminDashboard page", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    localStorage.clear();
    await db.users.clear();
    await db.school.clear();
    loadProfileMock.mockResolvedValue(ADMIN_PROFILE);
    getStoredSessionMock.mockReturnValue({
      id: "admin-1",
      email: "admin@school.bd",
      lastAuth: new Date().toISOString(),
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("approves pending teacher accounts and wires changePassword", async () => {
    await db.users.bulkPut([
      {
        id: "admin-1",
        email: "admin@school.bd",
        fullName: "প্রধান শিক্ষক",
        passwordHash: "pbkdf2$v2$210000$0011223344556677$00",
        role: "admin",
        approved: true,
        schoolId: "school",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: "pending-teacher-1",
        email: "newteacher@school.bd",
        fullName: "নতুন শিক্ষক",
        passwordHash: "pbkdf2$v2$210000$0011223344556677$00",
        role: "teacher",
        approved: false,
        schoolId: "school",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]);

    render(
      <MemoryRouter>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/অনুমোদনের অপেক্ষায় \(1 জন শিক্ষক\)/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "অনুমোদন করুন" }));
    await waitFor(async () => {
      const updated = await db.users.get("pending-teacher-1");
      expect(updated?.approved).toBe(true);
    });

    changePasswordMock.mockResolvedValue(undefined);
    fireEvent.change(screen.getByLabelText("বর্তমান পাসওয়ার্ড"), {
      target: { value: "oldpass123" },
    });
    fireEvent.change(screen.getByLabelText("নতুন পাসওয়ার্ড"), {
      target: { value: "newpass123" },
    });
    fireEvent.change(screen.getByLabelText("নতুন পাসওয়ার্ড নিশ্চিত করুন"), {
      target: { value: "newpass123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "পাসওয়ার্ড আপডেট করুন" }));

    await waitFor(() => {
      expect(changePasswordMock).toHaveBeenCalledWith(
        "admin@school.bd",
        "oldpass123",
        "newpass123",
      );
    });
  });

  it("runs initial cloud user sync at most once on mount without render looping", async () => {
    const syncSpy = vi
      .spyOn(services, "syncSchoolUsersFromCloud")
      .mockResolvedValue({
        ok: true,
        syncedCount: 1,
        addedCount: 0,
        updatedCount: 0,
      });

    await db.users.put({
      id: "admin-1",
      email: "admin@school.bd",
      fullName: "প্রধান শিক্ষক",
      passwordHash: "pbkdf2$v2$210000$0011223344556677$00",
      role: "admin",
      approved: true,
      schoolId: "school",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(syncSpy).toHaveBeenCalledTimes(1);
    });

    // Wait briefly to guarantee no continuous re-trigger / flashing loop
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(syncSpy).toHaveBeenCalledTimes(1);
  });
});
