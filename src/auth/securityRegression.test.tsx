import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { db } from "../db/schema";
import { resetTestDb } from "../test/dbHelper";
import { AuthProvider, useAuth } from "../contexts/AuthContext";
import { ProtectedRoute } from "../components/organisms/ProtectedRoute";
import * as localAuth from "../lib/localAuth";
import type { LocalProfile } from "../types";

function SessionProbe() {
  const { user, profile, loading, dbInitError } = useAuth();
  return (
    <div>
      <div data-testid="user">{user?.email ?? "null"}</div>
      <div data-testid="profile">{profile?.role ?? "null"}</div>
      <div data-testid="loading">{String(loading)}</div>
      <div data-testid="err">{dbInitError ?? "none"}</div>
    </div>
  );
}

describe("Security regression reproductions (pre-fix bugs)", () => {
  beforeEach(async () => {
    cleanup();
    await resetTestDb();
    vi.restoreAllMocks();
  });

  it("fails closed when profile load times out (never synthesizes teacher fallback)", async () => {
    localAuth.setStoredSession({
      id: "viewer-1",
      email: "viewer@school.local",
      lastAuth: new Date().toISOString(),
    });
    vi.spyOn(localAuth, "loadProfileLocal").mockImplementation(
      () => new Promise(() => {}), // hangs past DB_INIT_TIMEOUT_MS
    );

    vi.useFakeTimers();
    try {
      render(
        <MemoryRouter>
          <AuthProvider>
            <SessionProbe />
          </AuthProvider>
        </MemoryRouter>,
      );

      await vi.advanceTimersByTimeAsync(4500);
    } finally {
      vi.useRealTimers();
    }

    await waitFor(() => {
      expect(screen.getByTestId("loading").textContent).toBe("false");
    });
    // Must NEVER synthesize a fallback "teacher" profile on timeout
    expect(screen.getByTestId("profile").textContent).toBe("null");
    expect(screen.getByTestId("user").textContent).toBe("null");
    expect(screen.getByTestId("err").textContent).not.toBe("none");
  });

  it("blocks viewer role from privileged /app/settings route via ProtectedRoute policy", async () => {
    const viewerProfile: LocalProfile = {
      id: "v1",
      email: "viewer@school.local",
      full_name: "Viewer",
      role: "viewer",
      approved: true,
      school_id: "school",
      school: {
        id: "school",
        name: "S",
        village: "",
        postOffice: "",
        upazila: "",
        district: "",
      },
      created_at: "t",
      updated_at: "t",
    };

    const { useAuth: useAuthOrig } = await import("../contexts/AuthContext");
    void useAuthOrig;
    vi.spyOn(
      await import("../contexts/AuthContext"),
      "useAuth",
    ).mockReturnValue({
      user: { id: "v1", email: "viewer@school.local" },
      profile: viewerProfile,
      loading: false,
      dbInitError: null,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
      changePassword: vi.fn(),
    } as never);

    render(
      <MemoryRouter initialEntries={["/app/settings"]}>
        <Routes>
          <Route
            path="/app/settings"
            element={
              <ProtectedRoute resource="settings" action="update">
                <div>SETTINGS_SECRET</div>
              </ProtectedRoute>
            }
          />
          <Route path="/app" element={<div>REDIRECTED_APP</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText("SETTINGS_SECRET")).toBeNull();
    expect(screen.getByText("REDIRECTED_APP")).toBeInTheDocument();
  });

  it("blocks Dexie auditLogs store prior to v14 or proves auditLogs table exists", async () => {
    await db.open();
    expect(db.tables.map((t) => t.name)).toContain("auditLogs");
  });
});
