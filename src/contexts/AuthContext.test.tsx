import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider, useAuth } from "./AuthContext";
import * as localAuth from "../lib/localAuth";
import type { LocalProfile } from "../types";

function TestConsumer() {
  const { user, profile, loading, dbInitError, signIn, signUp, signOut } =
    useAuth();
  return (
    <div>
      <div data-testid="user">{user?.email ?? "none"}</div>
      <div data-testid="profile">{profile?.full_name ?? "none"}</div>
      <div data-testid="loading">{String(loading)}</div>
      <div data-testid="db-init-error">{dbInitError ?? "none"}</div>
      <button data-testid="signin" onClick={() => void signIn("a@b.c", "p")}>
        signin
      </button>
      <button
        data-testid="signup"
        onClick={() => void signUp("a@b.c", "p", "N", "S")}
      >
        signup
      </button>
      <button data-testid="signout" onClick={() => void signOut()}>
        signout
      </button>
    </div>
  );
}

function TestWrapper({ children }: { children: React.ReactNode }) {
  return (
    <MemoryRouter initialEntries={["/"]}>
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
    signOutLocal: vi.fn(),
  };
});

describe("AuthContext", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("init with no session => null user/profile, loading false", async () => {
    vi.mocked(localAuth.getStoredSession).mockReturnValue(null);
    render(
      <TestWrapper>
        <TestConsumer />
      </TestWrapper>,
    );
    expect(screen.getByTestId("user").textContent).toBe("none");
    expect(screen.getByTestId("profile").textContent).toBe("none");
    await waitFor(() =>
      expect(screen.getByTestId("loading").textContent).toBe("false"),
    );
  });

  it("init with valid stored session loads profile", async () => {
    vi.mocked(localAuth.getStoredSession).mockReturnValue({
      id: "u1",
      email: "a@b.c",
      lastAuth: new Date().toISOString(),
    });
    vi.mocked(localAuth.loadProfileLocal).mockResolvedValue({
      id: "u1",
      email: "a@b.c",
      full_name: "Teacher",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "School" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);
    render(
      <TestWrapper>
        <TestConsumer />
      </TestWrapper>,
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByTestId("user").textContent).toBe("a@b.c");
    expect(screen.getByTestId("profile").textContent).toBe("Teacher");
    expect(screen.getByTestId("loading").textContent).toBe("false");
  });

  it("signIn calls signInLocal with email and password", async () => {
    vi.mocked(localAuth.getStoredSession).mockReturnValue(null);
    vi.mocked(localAuth.signInLocal).mockResolvedValue({
      user: { id: "u1", email: "a@b.c" },
      profile: {
        id: "u1",
        email: "a@b.c",
        full_name: "T",
        role: "admin",
        approved: true,
        school_id: "school",
        school: { id: "school", name: "S" },
        created_at: "t",
        updated_at: "t",
      } as LocalProfile,
    });
    render(
      <TestWrapper>
        <TestConsumer />
      </TestWrapper>,
    );
    fireEvent.click(screen.getByTestId("signin"));
    expect(vi.mocked(localAuth.signInLocal)).toHaveBeenCalledWith("a@b.c", "p");
  });

  it("signOut calls signOutLocal", async () => {
    vi.mocked(localAuth.signOutLocal).mockResolvedValue(undefined);
    render(
      <TestWrapper>
        <TestConsumer />
      </TestWrapper>,
    );
    fireEvent.click(screen.getByTestId("signout"));
    expect(vi.mocked(localAuth.signOutLocal)).toHaveBeenCalled();
  });

  it("awaits dbInitPromise before calling loadProfileLocal", async () => {
    let resolveInit!: () => void;
    const dbInitPromise = new Promise<void>((resolve) => {
      resolveInit = resolve;
    });

    vi.mocked(localAuth.getStoredSession).mockReturnValue({
      id: "u1",
      email: "a@b.c",
      lastAuth: new Date().toISOString(),
    });
    vi.mocked(localAuth.loadProfileLocal).mockResolvedValue({
      id: "u1",
      email: "a@b.c",
      full_name: "Ready Teacher",
      role: "admin",
      approved: true,
      school_id: "school",
      school: { id: "school", name: "School" },
      created_at: "t",
      updated_at: "t",
    } as LocalProfile);

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AuthProvider dbInitPromise={dbInitPromise}>
          <TestConsumer />
        </AuthProvider>
      </MemoryRouter>,
    );

    // Give effect microtasks a tick — loadProfileLocal must NOT run until dbInitPromise resolves
    await new Promise((r) => setTimeout(r, 10));
    expect(vi.mocked(localAuth.loadProfileLocal)).not.toHaveBeenCalled();

    resolveInit();
    await waitFor(() =>
      expect(screen.getByTestId("profile").textContent).toBe("Ready Teacher"),
    );
    expect(vi.mocked(localAuth.loadProfileLocal)).toHaveBeenCalledTimes(1);
  });

  it("exposes dbInitError when dbInitPromise fails or times out", async () => {
    vi.mocked(localAuth.getStoredSession).mockReturnValue(null);
    const dbInitPromise = Promise.resolve({
      ok: false,
      timedOut: true,
      blocked: false,
      error: "IndexedDB open timed out",
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AuthProvider dbInitPromise={dbInitPromise}>
          <TestConsumer />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("loading").textContent).toBe("false"),
    );
    expect(screen.getByTestId("db-init-error").textContent).toBe(
      "IndexedDB open timed out",
    );
  });
});
