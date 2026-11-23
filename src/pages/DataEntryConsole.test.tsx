import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import DataEntryConsole from "./DataEntryConsole";
import { AuthProvider } from "../contexts/AuthContext";
import type { LocalProfile } from "../types";
import { db } from "../db/schema";
import * as localAuth from "../lib/localAuth";

function TestWrapper({ children }: { children: import("react").ReactNode }) {
  return (
    <MemoryRouter
      initialEntries={["/app/data-entry"]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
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
const getStoredSessionMock = vi.mocked(localAuth.getStoredSession);

const PROFILE: LocalProfile = {
  id: "u1",
  email: "teacher@school.edu.bd",
  full_name: "শিক্ষক",
  role: "admin",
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

async function seedBasic() {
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
      subjects: [
        { id: "bn", name: "বাংলা", fullMarks: 50 },
        { id: "mt", name: "গণিত", fullMarks: 40 },
      ],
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
      termMarks: {},
    },
    {
      schoolId: "school",
      id: "1_2",
      classId: 1,
      roll: 2,
      name: "শিক্ষার্থী দুই",
      marks: {},
      termMarks: {},
    },
  ]);
}

function signInMock() {
  loadProfileMock.mockResolvedValue(PROFILE);
  getStoredSessionMock.mockResolvedValue({
    id: "u1",
    email: "teacher@school.edu.bd",
  });
}

describe("DataEntryConsole page", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    localStorage.clear();
    await db.school.clear();
    await db.classes.clear();
    await db.students.clear();
    await db.gradingScale.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("saves Bengali numeral mark input as a clean number", async () => {
    signInMock();
    await seedBasic();
    render(
      <TestWrapper>
        <DataEntryConsole />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );
    const input = screen
      .getAllByRole("textbox")
      .find((el) => el.getAttribute("aria-label") === "শিক্ষার্থী এক — বাংলা");
    expect(input).toBeInTheDocument();
    fireEvent.change(input!, { target: { value: "৪৫" } });
    fireEvent.blur(input!);
    await waitFor(async () => {
      const student = await db.students.get("1_1");
      expect(student?.termMarks?.term1?.["বাংলা"]).toBe(45);
    });
  });

  it("Enter moves focus to the next student row in the same column", async () => {
    signInMock();
    await seedBasic();
    render(
      <TestWrapper>
        <DataEntryConsole />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );
    const inputs = screen.getAllByRole("textbox");
    const first = inputs.find(
      (el) => el.getAttribute("aria-label") === "শিক্ষার্থী এক — বাংলা",
    );
    const second = inputs.find(
      (el) => el.getAttribute("aria-label") === "শিক্ষার্থী দুই — বাংলা",
    );
    expect(first).toBeInTheDocument();
    expect(second).toBeInTheDocument();
    fireEvent.focus(first!);
    fireEvent.keyDown(first!, { key: "Enter", code: "Enter" });
    await waitFor(() => {
      expect(document.activeElement).toBe(second);
    });
  });

  it("শুধু অসম্পূর্ণ filter hides completed rows", async () => {
    signInMock();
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
        termMarks: { term1: { বাংলা: 40 } },
      },
      {
        schoolId: "school",
        id: "1_2",
        classId: 1,
        roll: 2,
        name: "শিক্ষার্থী দুই",
        marks: {},
        termMarks: { term1: {} },
      },
    ]);
    render(
      <TestWrapper>
        <DataEntryConsole />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );
    expect(screen.getByText(/শিক্ষার্থী দুই/)).toBeInTheDocument();
    const btn = screen.getByRole("button", { name: /শুধু অসম্পূর্ণ/ });
    fireEvent.click(btn);
    await waitFor(() => {
      expect(screen.queryByText(/শিক্ষার্থী এক/)).not.toBeInTheDocument();
      expect(screen.getByText(/শিক্ষার্থী দুই/)).toBeInTheDocument();
    });
  });

  it("out-of-range mark is flagged invalid and not persisted", async () => {
    signInMock();
    await seedBasic();
    render(
      <TestWrapper>
        <DataEntryConsole />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );
    const input = await screen.findByLabelText("শিক্ষার্থী এক — বাংলা");
    fireEvent.change(input, { target: { value: "৫৫" } });
    await waitFor(() => {
      const currentInput = screen.getByLabelText("শিক্ষার্থী এক — বাংলা");
      expect(currentInput.classList.contains("border-red-500")).toBe(true);
    }, { timeout: 3000 });
    const currentInput = screen.getByLabelText("শিক্ষার্থী এক — বাংলা");
    fireEvent.blur(currentInput);
    await waitFor(async () => {
      const student = await db.students.get("1_1");
      expect(student?.termMarks?.term1?.["বাংলা"]).toBeUndefined();
    }, { timeout: 3000 });
  });
});
