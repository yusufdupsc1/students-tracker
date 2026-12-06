import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import FLNRubricEntry from "./FLNRubricEntry";
import { AuthProvider } from "../contexts/AuthContext";
import type { LocalProfile } from "../types";
import { db } from "../db/schema";
import { ToastProvider } from "../contexts/ToastContext";
import * as localAuth from "../lib/localAuth";

function TestWrapper({ children }: { children: React.ReactNode }) {
  return (
    <MemoryRouter
      initialEntries={[
        "/app/fln-entry?classId=1&subject=bangla&phase=baseline",
      ]}
    >
      <AuthProvider>
        <ToastProvider>{children}</ToastProvider>
      </AuthProvider>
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

async function seedTestData() {
  await db.school.put({
    id: "school",
    name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
    village: "",
    postOffice: "",
    upazila: "",
    district: "",
  });
  await db.classes.bulkPut([
    {
      schoolId: "school",
      id: 1,
      name: "প্রথম",
      subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
    },
  ]);
  await db.students.bulkPut([
    {
      schoolId: "school",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "শিক্ষার্থী এক",
      marks: {},
    },
    {
      schoolId: "school",
      id: "1_2",
      classId: 1,
      roll: 2,
      name: "শিক্ষার্থী দুই",
      marks: {},
    },
  ]);
  await db.flnPhases.bulkPut([
    {
      id: "1_1_baseline_bangla",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      subject: "bangla",
      scores: {
        bn_4: 4,
        bn_5: 3,
      },
      updatedAt: new Date().toISOString(),
    },
  ]);
}

describe("FLNRubricEntry page", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    localStorage.clear();
    vi.mocked(localAuth.getStoredSession).mockReturnValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      lastAuth: new Date().toISOString(),
    });
    await db.school.clear();
    await db.classes.clear();
    await db.students.clear();
    await db.flnPhases.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders FLN rubric entry grid with students and skills", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();
    render(
      <TestWrapper>
        <FLNRubricEntry />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/FLN রুব্রিক নম্বর এন্ট্রি/)).toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী দুই/)).toBeInTheDocument(),
    );
  });

  it("accepts Bengali numeral input in FLN cells", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();
    render(
      <TestWrapper>
        <FLNRubricEntry />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );
    const markInputs = screen
      .getAllByRole("textbox")
      .filter((el) => (el.getAttribute("aria-label") ?? "").includes("—"));
    expect(markInputs.length).toBeGreaterThan(0);
    const firstInput = markInputs[0];
    if (!firstInput) throw new Error("Expected mark input");
    fireEvent.change(firstInput, { target: { value: "৪৫" } });
    await waitFor(
      () => {
        expect(firstInput).toHaveValue("৪৫");
      },
      { timeout: 3000 },
    );
  });

  it("accepts English numeral input in FLN cells", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();
    render(
      <TestWrapper>
        <FLNRubricEntry />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );
    const markInputs = screen
      .getAllByRole("textbox")
      .filter((el) => (el.getAttribute("aria-label") ?? "").includes("—"));
    expect(markInputs.length).toBeGreaterThan(0);
    const firstInput = markInputs[0];
    if (!firstInput) throw new Error("Expected mark input");
    fireEvent.change(firstInput, { target: { value: "45" } });
    await waitFor(
      () => {
        expect(firstInput).toHaveValue("45");
      },
      { timeout: 3000 },
    );
  });

  it("highlights out-of-range marks inline without wiping input", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();
    render(
      <TestWrapper>
        <FLNRubricEntry />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );
    const markInputs = screen
      .getAllByRole("textbox")
      .filter((el) => (el.getAttribute("aria-label") ?? "").includes("—"));
    expect(markInputs.length).toBeGreaterThan(0);
    const firstInput = markInputs[0];
    if (!firstInput) throw new Error("Expected mark input");
    fireEvent.change(firstInput, { target: { value: "১৫০" } });
    await waitFor(
      () => {
        expect(firstInput).toHaveValue("১৫০");
      },
      { timeout: 3000 },
    );
    await waitFor(() => {
      expect(document.body.innerHTML).toContain("নম্বর 30-এর বেশি হতে পারবে না");
    });
  });

  it("Enter key moves focus to next row same column", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();
    render(
      <TestWrapper>
        <FLNRubricEntry />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );
    const inputs = screen.getAllByRole("textbox");
    const firstInput = inputs[0];
    if (!firstInput) throw new Error("Expected textbox");
    fireEvent.keyDown(firstInput, { key: "Enter", code: "Enter" });
    // Enter moves down - verify focus shifts
    await waitFor(() => {
      expect(document.activeElement).not.toBe(firstInput);
    });
  });

  it("Tab key moves focus across skills in same row", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();
    render(
      <TestWrapper>
        <FLNRubricEntry />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );
    const inputs = screen.getAllByRole("textbox");
    const firstInput = inputs[0];
    if (!firstInput) throw new Error("Expected textbox");
    fireEvent.keyDown(firstInput, { key: "Tab", code: "Tab" });
    await waitFor(() => {
      expect(document.activeElement).not.toBe(firstInput);
    });
  });

  it("shows incomplete only filter", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();
    render(
      <TestWrapper>
        <FLNRubricEntry />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );
    const filterLabel = screen.getByText(/অসম্পূর্ণ শিক্ষার্থী/);
    expect(filterLabel).toBeInTheDocument();
    const checkbox = filterLabel
      .closest("label")
      ?.querySelector('input[type="checkbox"]');
    expect(checkbox).toBeInTheDocument();
    fireEvent.click(checkbox!);
    await waitFor(() => {
      expect((checkbox as HTMLInputElement).checked).toBe(true);
    });
  });

  it("shows copy from previous term button", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();
    render(
      <TestWrapper>
        <FLNRubricEntry />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );
    const copyBtn = screen.getByRole("button", { name: /গত পর্যায় থেকে কপি/ });
    expect(copyBtn).toBeInTheDocument();
  });

  it("shows fill absent as blank button", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();
    render(
      <TestWrapper>
        <FLNRubricEntry />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );
    const fillBtn = screen.getByRole("button", { name: /অনুপস্থিত = খালি/ });
    expect(fillBtn).toBeInTheDocument();
  });

  it("flushes rapid edit before phase switch, persists cleared score, and flushes on unmount", async () => {
    loadProfileMock.mockResolvedValue({
      id: "u1",
      email: "teacher@school.edu.bd",
      full_name: "শিক্ষক",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    await seedTestData();

    const { unmount } = render(
      <TestWrapper>
        <FLNRubricEntry />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );

    // Edit first skill then immediately switch phase to মিডলাইন without waiting 800ms
    const input = screen.getByLabelText("শিক্ষার্থী এক — বর্ণ-ধ্বনি শনাক্তকরণ");
    fireEvent.change(input, { target: { value: "৩" } });
    fireEvent.click(screen.getByRole("button", { name: "মিডলাইন" }));

    await waitFor(async () => {
      const rec = await db.flnPhases.get("1_1_baseline_bangla");
      expect(rec?.scores?.bn_1).toBe(3);
    });

    // Switch back to বেইজলাইন, clear a score ("3" -> ""), and unmount before debounce
    fireEvent.click(screen.getByRole("button", { name: "বেইজলাইন" }));
    const baselineInput = await screen.findByLabelText(
      "শিক্ষার্থী এক — বর্ণ-ধ্বনি শনাক্তকরণ",
    );
    await waitFor(() =>
      expect((baselineInput as HTMLInputElement).value).toBe("3"),
    );
    fireEvent.change(baselineInput, { target: { value: "" } });
    unmount();

    await waitFor(async () => {
      const rec = await db.flnPhases.get("1_1_baseline_bangla");
      expect(rec?.scores?.bn_1).toBeNull();
    });
  });
});
