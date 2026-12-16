import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import Layout from "./AppShellTemplate";
import { AuthProvider } from "../../contexts/AuthContext";
import { db } from "../../db/schema";
import * as localAuth from "../../lib/localAuth";
import * as backupLib from "../../lib/backup";
import type { LocalProfile } from "../../types";

vi.mock("../../lib/localAuth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/localAuth")>();
  return {
    ...actual,
    loadProfileLocal: vi.fn(),
    getStoredSession: vi.fn(),
  };
});

vi.mock("../../lib/backup", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/backup")>();
  return {
    ...actual,
    downloadBackup: vi.fn().mockResolvedValue("{}"),
    getBackupFreshness: vi.fn().mockReturnValue({
      needsBackup: true,
      daysAgo: 8,
      message: "শেষ ব্যাকআপ 8 দিন আগের",
    }),
  };
});

const loadProfileMock = vi.mocked(localAuth.loadProfileLocal);
const getStoredSessionMock = vi.mocked(localAuth.getStoredSession);
const downloadBackupMock = vi.mocked(backupLib.downloadBackup);
const getBackupFreshnessMock = vi.mocked(backupLib.getBackupFreshness);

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

describe("Layout - Smart Backup SLA Banner", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    loadProfileMock.mockResolvedValue(PROFILE);
    getStoredSessionMock.mockReturnValue({
      id: "u1",
      email: PROFILE.email,
      lastAuth: new Date().toISOString(),
    });
    await db.school.put({
      id: "school",
      name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      village: "",
      postOffice: "",
      upazila: "",
      district: "",
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders backup SLA banner when needsBackup is true and triggers 1-click backup", async () => {
    getBackupFreshnessMock.mockReturnValue({
      needsBackup: true,
      daysAgo: 8,
      message: "শেষ ব্যাকআপ 8 দিন আগের",
    });

    render(
      <MemoryRouter initialEntries={["/app"]}>
        <AuthProvider>
          <Routes>
            <Route path="app" element={<Layout />}>
              <Route index element={<div>কন্টেন্ট</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/শেষ ব্যাকআপ 8 দিন আগের/)).toBeInTheDocument();
    });

    const backupBtn = screen.getByRole("button", { name: "এখনই ব্যাকআপ নিন" });
    expect(backupBtn).toBeInTheDocument();

    fireEvent.click(backupBtn);

    await waitFor(() => {
      expect(downloadBackupMock).toHaveBeenCalledTimes(1);
    });
  });

  it("dismisses the backup banner when dismiss button is clicked", async () => {
    getBackupFreshnessMock.mockReturnValue({
      needsBackup: true,
      daysAgo: 8,
      message: "শেষ ব্যাকআপ 8 দিন আগের",
    });

    render(
      <MemoryRouter initialEntries={["/app"]}>
        <AuthProvider>
          <Routes>
            <Route path="app" element={<Layout />}>
              <Route index element={<div>কন্টেন্ট</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/শেষ ব্যাকআপ 8 দিন আগের/)).toBeInTheDocument();
    });

    const closeBtn = screen.getByRole("button", {
      name: "ব্যাকআপ বার্তা বন্ধ করুন",
    });
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(
        screen.queryByText(/শেষ ব্যাকআপ 8 দিন আগের/),
      ).not.toBeInTheDocument();
    });
  });

  it("renders daily attendance menu in desktop sidebar, mobile topbar, and mobile More sheet", async () => {
    render(
      <MemoryRouter initialEntries={["/app"]}>
        <AuthProvider>
          <Routes>
            <Route path="app" element={<Layout />}>
              <Route index element={<div>কন্টেন্ট</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    const sidebar = screen.getByRole("navigation", {
      name: "প্রধান সাইডবার নেভিগেশন",
    });
    await waitFor(() => {
      expect(sidebar).toHaveTextContent("দৈনন্দিন কার্যক্রম");
      expect(sidebar).toHaveTextContent("শিক্ষার্থী ব্যবস্থাপনা");
      expect(sidebar).toHaveTextContent("FLN ও বিশ্লেষণ");
      expect(sidebar).toHaveTextContent("সিস্টেম ও ব্যাকআপ");
      expect(sidebar).toHaveTextContent("FLN ককপিট");
    });

    const sidebarAttendanceLink = await screen.findByRole("link", {
      name: "দৈনিক উপস্থিতি",
    });
    expect(sidebarAttendanceLink).toHaveAttribute("href", "/app/attendance");

    const mobileQuickAttendance = screen.getByRole("link", {
      name: "দৈনিক উপস্থিতি নিন",
    });
    expect(mobileQuickAttendance).toHaveAttribute("href", "/app/attendance");

    fireEvent.click(screen.getByRole("button", { name: /আরও মেনু খুলুন/ }));
    const sheetDialog = await screen.findByRole("dialog");
    expect(sheetDialog).toBeInTheDocument();
    expect(sheetDialog).toHaveTextContent("শিক্ষার্থী ও আইডি");
    expect(sheetDialog).toHaveTextContent("FLN ও বিশ্লেষণ");
    expect(sheetDialog).toHaveTextContent("সিস্টেম ও ব্যাকআপ");
    const sheetLinks = Array.from(sheetDialog.querySelectorAll("a"));
    expect(
      sheetLinks.some(
        (a) =>
          a.getAttribute("href") === "/app/attendance" &&
          a.textContent?.includes("দৈনিক উপস্থিতি"),
      ),
    ).toBe(true);
  });
});
