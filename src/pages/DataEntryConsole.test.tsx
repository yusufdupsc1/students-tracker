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
import { ToastProvider } from "../contexts/ToastContext";
import type { LocalProfile } from "../types";
import { db } from "../db/schema";
import * as localAuth from "../lib/localAuth";

function TestWrapper({ children }: { children: import("react").ReactNode }) {
  return (
    <MemoryRouter initialEntries={["/app/data-entry"]}>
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

async function switchToTotalMode() {
  const btn = await screen.findByRole("button", { name: "একক মোট নম্বর" });
  fireEvent.click(btn);
}

function signInMock() {
  loadProfileMock.mockResolvedValue(PROFILE);
  getStoredSessionMock.mockReturnValue({
    id: "u1",
    email: "teacher@school.edu.bd",
    lastAuth: new Date().toISOString(),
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
    await switchToTotalMode();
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
    await switchToTotalMode();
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
    await switchToTotalMode();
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
    await switchToTotalMode();
    await switchToTotalMode();
    const input = await screen.findByLabelText("শিক্ষার্থী এক — বাংলা");
    fireEvent.change(input, { target: { value: "৫৫" } });
    await waitFor(
      () => {
        const currentInput = screen.getByLabelText("শিক্ষার্থী এক — বাংলা");
        expect(currentInput.classList.contains("border-red-500")).toBe(true);
      },
      { timeout: 3000 },
    );
    const currentInput = screen.getByLabelText("শিক্ষার্থী এক — বাংলা");
    fireEvent.blur(currentInput);
    await waitFor(
      async () => {
        const student = await db.students.get("1_1");
        expect(student?.termMarks?.term1?.["বাংলা"]).toBeUndefined();
      },
      { timeout: 3000 },
    );
  });

  it("Tab moves focus across subjects in the same row", async () => {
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
    await switchToTotalMode();
    const firstSubject = screen.getByLabelText("শিক্ষার্থী এক — বাংলা");
    const secondSubject = screen.getByLabelText("শিক্ষার্থী এক — গণিত");
    fireEvent.focus(firstSubject);
    fireEvent.keyDown(firstSubject, { key: "Tab", code: "Tab" });
    await waitFor(() => {
      expect(document.activeElement).toBe(secondSubject);
    });
  });

  it("ArrowDown and ArrowUp move focus between rows in same column", async () => {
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
    await switchToTotalMode();
    const row1 = screen.getByLabelText("শিক্ষার্থী এক — বাংলা");
    const row2 = screen.getByLabelText("শিক্ষার্থী দুই — বাংলা");
    fireEvent.focus(row1);
    fireEvent.keyDown(row1, { key: "ArrowDown", code: "ArrowDown" });
    await waitFor(() => {
      expect(document.activeElement).toBe(row2);
    });
    fireEvent.keyDown(row2, { key: "ArrowUp", code: "ArrowUp" });
    await waitFor(() => {
      expect(document.activeElement).toBe(row1);
    });
  });

  it("shows copy from previous term and fill absent buttons and triggers undo toast", async () => {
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
    await switchToTotalMode();
    const absentBtn = screen.getByRole("button", { name: /অনুপস্থিত = ফাঁকা/ });
    expect(absentBtn).toBeInTheDocument();
    expect(screen.queryByText(/এন্টার\/↓: নিচের সারি/)).not.toBeInTheDocument();
    fireEvent.click(absentBtn);
    await waitFor(() => {
      expect(
        screen.getByText(/অনুপস্থিত শিক্ষার্থীদের নম্বর খালি করা হয়েছে/),
      ).toBeInTheDocument();
      expect(
        screen.getAllByRole("button", { name: /পূর্বাবস্থায় আনুন/ }).length,
      ).toBeGreaterThanOrEqual(1);
    });
  });

  it("flushes rapid edit before class switch without losing data", async () => {
    signInMock();
    await seedBasic();
    await db.classes.put({
      schoolId: "school",
      id: 2,
      name: "দ্বিতীয়",
      subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
    });

    render(
      <TestWrapper>
        <DataEntryConsole />
      </TestWrapper>,
    );
    await waitFor(() =>
      expect(screen.getByText(/শিক্ষার্থী এক/)).toBeInTheDocument(),
    );
    await switchToTotalMode();

    const input = screen.getByLabelText("শিক্ষার্থী এক — বাংলা");
    fireEvent.change(input, { target: { value: "৩৮" } });

    // Switch class immediately BEFORE debounce timeout fires
    const select = screen.getByLabelText("শ্রেণি:");
    fireEvent.change(select, { target: { value: "2" } });

    await waitFor(async () => {
      const st = await db.students.get("1_1");
      expect(st?.termMarks?.term1?.["বাংলা"]).toBe(38);
    });
  });

  it("tracks cleared cell as dirty for beforeunload and persists null cleanly", async () => {
    signInMock();
    await seedBasic();
    await db.students.update("1_1", {
      marks: { বাংলা: 40 },
      termMarks: { term1: { বাংলা: 40 } },
    });

    render(
      <TestWrapper>
        <DataEntryConsole />
      </TestWrapper>,
    );
    await switchToTotalMode();
    const input = await screen.findByLabelText("শিক্ষার্থী এক — বাংলা");
    expect((input as HTMLInputElement).value).toBe("40");

    // Clear existing saved mark
    fireEvent.change(input, { target: { value: "" } });

    // beforeunload must warn while cleared edit is unsaved
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);

    fireEvent.blur(input);
    await waitFor(async () => {
      const st = await db.students.get("1_1");
      expect(st?.termMarks?.term1?.["বাংলা"]).toBeNull();
    });
  });

  it("flushes unsaved mark edits immediately on unmount", async () => {
    signInMock();
    await seedBasic();

    const { unmount } = render(
      <TestWrapper>
        <DataEntryConsole />
      </TestWrapper>,
    );
    await switchToTotalMode();
    const input = await screen.findByLabelText("শিক্ষার্থী এক — বাংলা");
    fireEvent.change(input, { target: { value: "৪১" } });
    unmount();

    await waitFor(async () => {
      const st = await db.students.get("1_1");
      expect(st?.termMarks?.term1?.["বাংলা"]).toBe(41);
    });
  });

  it("saves Formative (ধারাবাহিক) and Summative (সামষ্টিক) split marks and auto-sums total", async () => {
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
    const formativeInput = screen.getByLabelText(
      "শিক্ষার্থী এক — বাংলা ধারাবাহিক",
    );
    const summativeInput = screen.getByLabelText("শিক্ষার্থী এক — বাংলা সামষ্টিক");
    fireEvent.change(formativeInput, { target: { value: "২২" } });
    fireEvent.change(summativeInput, { target: { value: "২৩" } });
    fireEvent.blur(summativeInput);

    await waitFor(async () => {
      const student = await db.students.get("1_1");
      expect(student?.termMarks?.term1?.["বাংলা"]).toBe(45);
      expect(student?.termMarks?.split?.term1?.["বাংলা"]).toEqual({
        formative: 22,
        summative: 23,
      });
    });
  });
});
