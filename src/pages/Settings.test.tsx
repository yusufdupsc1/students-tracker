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
    vi.mocked(localAuth.getStoredSession).mockReturnValue({
      id: "u1",
      email: "a@b.c",
      lastAuth: new Date().toISOString(),
    });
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
      approved: true,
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
      approved: true,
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
      approved: true,
      school_id: "school",
      school: { id: "school", name: "Test School" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await db.gradingScale.bulkPut([
      { schoolId: "school", minPercent: 0, gpa: 0, grade: "F", remark: "x" },
      { schoolId: "school", minPercent: 33, gpa: 1, grade: "D", remark: "y" },
    ]);
    const putSpy = vi.spyOn(db.gradingScale, "bulkPut");
    render(
      <TestWrapper>
        <Settings />
      </TestWrapper>,
    );
    await waitFor(
      () => expect(screen.getByLabelText("ন্যূনতম % (D)")).toBeInTheDocument(),
      { timeout: 3500 },
    );
    const minPercentInput = screen.getByLabelText("ন্যূনতম % (D)");
    fireEvent.change(minPercentInput, { target: { value: "35" } });
    await waitFor(() => expect(putSpy).toHaveBeenCalled(), { timeout: 3500 });
    expect(await db.gradingScale.count()).toBeGreaterThan(0);
    putSpy.mockRestore();
  });

  it("editing or deleting one Bengali subject touches only that subject", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "a@b.c",
      full_name: "Teacher",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "Test School" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);

    const { DEFAULT_CLASSES } = await import("../db/seed");
    const defaultClass = DEFAULT_CLASSES[0];
    if (!defaultClass) throw new Error("Expected default class");
    await db.classes.clear();
    await db.classes.put(defaultClass);

    render(
      <TestWrapper>
        <Settings />
      </TestWrapper>,
    );

    const subjectInputs = await screen.findAllByLabelText("বিষয় (ক্লাস প্রথম)");
    expect(subjectInputs).toHaveLength(3);

    // Edit only the first Bengali subject ("বাংলা")
    const firstSubjectInput = subjectInputs[0];
    if (!firstSubjectInput) throw new Error("Expected subject input");
    fireEvent.change(firstSubjectInput, { target: { value: "বাংলা প্রথম" } });
    const updatedInputs = screen.getAllByLabelText("বিষয় (ক্লাস প্রথম)");
    expect((updatedInputs[0] as HTMLInputElement).value).toBe("বাংলা প্রথম");
    expect((updatedInputs[1] as HTMLInputElement).value).toBe("English");
    expect((updatedInputs[2] as HTMLInputElement).value).toBe("গণিত");

    // Delete only "গণিত" — "বাংলা প্রথম" and "English" must remain
    const deleteBtn = screen.getByRole("button", { name: "বিষয় মুছুন (গণিত)" });
    fireEvent.click(deleteBtn);
    const remainingInputs = screen.getAllByLabelText("বিষয় (ক্লাস প্রথম)");
    expect(remainingInputs).toHaveLength(2);
    expect((remainingInputs[0] as HTMLInputElement).value).toBe("বাংলা প্রথম");
    expect((remainingInputs[1] as HTMLInputElement).value).toBe("English");
  });

  it("renders password change card and rejects SVG logo uploads", async () => {
    vi.mocked(localAuth.getStoredSession).mockReturnValue({
      id: "u1",
      email: "a@b.c",
      lastAuth: new Date().toISOString(),
    });
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "a@b.c",
      full_name: "Teacher",
      role: "admin",
      approved: true,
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

    expect(
      await screen.findByRole("heading", { name: "পাসওয়ার্ড পরিবর্তন" }),
    ).toBeInTheDocument();

    const logoInput = screen.getByLabelText("স্কুল লোগো আপলোড");
    const svgFile = new File(["<svg></svg>"], "bad.svg", {
      type: "image/svg+xml",
    });
    fireEvent.change(logoInput, { target: { files: [svgFile] } });
    expect(
      await screen.findByText(/শুধুমাত্র PNG, JPG, WebP বা GIF ছবি/),
    ).toBeInTheDocument();

    await waitFor(() => expect(localAuth.loadProfileLocal).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "পাসওয়ার্ড আপডেট করুন" }));
    expect(
      await screen.findByText("সব পাসওয়ার্ড ফিল্ড পূরণ করুন।"),
    ).toBeInTheDocument();
  });
});
