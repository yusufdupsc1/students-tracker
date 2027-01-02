import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Login from "./Login";
import { AuthProvider } from "../contexts/AuthContext";
import type { LocalProfile } from "../types";
import * as localAuth from "../lib/localAuth";

function TestWrapper({ children }: { children: React.ReactNode }) {
  return (
    <MemoryRouter
      initialEntries={["/login?returnTo=%2Fapp%2Freport-card%3FclassId%3D2"]}
    >
      <AuthProvider>{children}</AuthProvider>
    </MemoryRouter>
  );
}

vi.mock("../lib/localAuth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/localAuth")>();
  return {
    ...actual,
    signInLocal: vi.fn(),
    signUpLocal: vi.fn(),
    loadProfileLocal: vi.fn(),
    getStoredSession: vi.fn(),
    setStoredSession: vi.fn(),
    clearStoredSession: vi.fn(),
  };
});

const signInMock = vi.mocked(localAuth.signInLocal);

describe("Login page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders the login form with Bengali headings and inputs", () => {
    render(
      <TestWrapper>
        <Login />
      </TestWrapper>,
    );
    expect(screen.getByRole("heading", { name: "স্বাগতম" })).toBeInTheDocument();
    expect(screen.getByLabelText(/ইমেইল/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/•/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /লগইন/ })).toBeInTheDocument();
  });

  it("shows Bengali error on empty submit and does not call signIn", async () => {
    render(
      <TestWrapper>
        <Login />
      </TestWrapper>,
    );
    fireEvent.click(screen.getByRole("button", { name: /লগইন/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("ইমেইল ও পাসওয়ার্ড দিন");
    expect(signInMock).not.toHaveBeenCalled();
  });

  it("calls signIn with email/password and navigates to returnTo on success", async () => {
    signInMock.mockResolvedValue({
      user: { id: "u1", email: "a@b.c" },
      profile: {
        id: "u1",
        email: "a@b.c",
        full_name: "T",
        role: "admin",
        school_id: "school",
        school: { id: "school", name: "S" },
        created_at: "t",
        updated_at: "t",
      } as LocalProfile,
    });
    render(
      <TestWrapper>
        <Login />
      </TestWrapper>,
    );
    const emailInput = screen.getByLabelText(/ইমেইল/);
    const passInput = screen.getByPlaceholderText(/•/);
    fireEvent.change(emailInput, { target: { value: "a@b.c" } });
    fireEvent.change(passInput, { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: /লগইন/ }));
    await new Promise((r) => setTimeout(r, 0));
    expect(signInMock).toHaveBeenCalledWith("a@b.c", "secret123");
  });

  it("shows error when signIn fails", async () => {
    signInMock.mockRejectedValue(new Error("পাসওয়ার্ড ভুল হয়েছে।"));
    render(
      <TestWrapper>
        <Login />
      </TestWrapper>,
    );
    fireEvent.change(screen.getByLabelText(/ইমেইল/), {
      target: { value: "a@b.c" },
    });
    fireEvent.change(screen.getByPlaceholderText(/•/), {
      target: { value: "wrong" },
    });
    fireEvent.click(screen.getByRole("button", { name: /লগইন/ }));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByRole("alert")).toHaveTextContent("পাসওয়ার্ড ভুল হয়েছে।");
  });

  it("shows verification success banner and prefills email when redirected with verified=1", () => {
    render(
      <MemoryRouter
        initialEntries={["/login?verified=1&email=hridoy135278%40gmail.com"]}
      >
        <AuthProvider>
          <Login />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "ইমেইল ভেরিফিকেশন সফল হয়েছে!",
    );
    expect(screen.getByLabelText(/ইমেইল/)).toHaveValue(
      "hridoy135278@gmail.com",
    );
    expect(document.activeElement).toBe(screen.getByPlaceholderText(/•/));
  });

  it("shows verifyPending banner with school code and prefilled email", () => {
    render(
      <MemoryRouter
        initialEntries={[
          "/login?verifyPending=1&email=newadmin%40school.edu.bd&schoolCode=sch-abc123",
        ]}
      >
        <AuthProvider>
          <Login />
        </AuthProvider>
      </MemoryRouter>,
    );
    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent("ইমেইল ভেরিফিকেশন লিংক পাঠানো হয়েছে");
    expect(banner).toHaveTextContent("sch-abc123");
    expect(screen.getByLabelText(/ইমেইল/)).toHaveValue(
      "newadmin@school.edu.bd",
    );
  });
});
