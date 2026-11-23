import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Settings from "./Settings";
import { AuthProvider } from "../contexts/AuthContext";
import type { LocalProfile } from "../types";
import { db } from "../db/schema";
import * as localAuth from "../lib/localAuth";

function TestWrapper({ children }: { children: React.ReactNode }) {
  return (
    <MemoryRouter initialEntries={["/app/settings"]}>
      <AuthProvider>{children}</AuthProvider>
    </MemoryRouter>
  );
}

vi.mock("../lib/localAuth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/localAuth")>();
  return {
    ...actual,
    loadProfileLocal: vi.fn(),
    getStoredSession: vi.fn(),
  };
});

const loadProfileMock = vi.mocked(localAuth.loadProfileLocal);

describe("Settings page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders settings heading and grading scale section", () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "a@b.c",
      full_name: "Teacher",
      role: "admin",
      school_id: "school",
      school: { id: "school", name: "Test School" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    render(
      <TestWrapper>
        <Settings />
      </TestWrapper>,
    );
    expect(screen.getByRole("heading", { name: "সেটিংস" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /গ্রেড স্কেল/ }),
    ).toBeInTheDocument();
  });

  it("shows validation message when grading scale is empty", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "a@b.c",
      full_name: "Teacher",
      role: "admin",
      school_id: "school",
      school: { id: "school", name: "Test School" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await db.gradingScale.clear();
    render(
      <TestWrapper>
        <Settings />
      </TestWrapper>,
    );
    await waitFor(() => {
      expect(
        screen.getByText("কমপক্ষে একটি গ্রেড সারি থাকতে হবে।"),
      ).toBeInTheDocument();
    });
  });

  it("persists a valid grading scale row via db transaction", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "a@b.c",
      full_name: "Teacher",
      role: "admin",
      school_id: "school",
      school: { id: "school", name: "Test School" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await db.gradingScale.bulkPut([
      { schoolId: "school", minPercent: 0, gpa: 0, grade: "F", remark: "x" },
    ]);
    const putSpy = vi.spyOn(db.gradingScale, "bulkPut");
    render(
      <TestWrapper>
        <Settings />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getAllByLabelText(/ন্যূনতম %/).length).toBeGreaterThan(0),
    );
    const minPercentInput = screen.getAllByLabelText(/ন্যূনতম %/)[0];
    fireEvent.change(minPercentInput, { target: { value: "35" } });
    await waitFor(() => expect(putSpy).toHaveBeenCalled());
    expect(await db.gradingScale.count()).toBeGreaterThan(0);
    putSpy.mockRestore();
  });
});
