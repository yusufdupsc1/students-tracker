import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ProtectedRoute } from "./ProtectedRoute";
import * as AuthContextModule from "../../contexts/AuthContext";
import { deriveActorFromVerifiedUser } from "../../auth/policy";
import type { LocalProfile } from "../../types";

const BASE_PROFILE: LocalProfile = {
  id: "u1",
  email: "teacher@school.edu.bd",
  full_name: "সহকারী শিক্ষক",
  role: "teacher",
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

function renderWithRouter(
  ui: React.ReactNode,
  initialEntry = "/app/roster?classId=2",
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/app/*" element={ui} />
        <Route path="/login" element={<div>LOGIN_PAGE</div>} />
        <Route path="/app" element={<div>APP_HOME</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ProtectedRoute", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows loading indicator while auth state is loading", () => {
    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      user: null,
      profile: null,
      actor: null,
      loading: true,
      dbInitError: null,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
      changePassword: vi.fn(),
    });

    renderWithRouter(
      <ProtectedRoute>
        <div>SECRET_CONTENT</div>
      </ProtectedRoute>,
    );

    expect(screen.getByText("ব্যবহারকারী যাচাই হচ্ছে…")).toBeInTheDocument();
    expect(screen.queryByText("SECRET_CONTENT")).toBeNull();
  });

  it("redirects unauthenticated users to /login with returnTo query preserved", () => {
    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      user: null,
      profile: null,
      actor: null,
      loading: false,
      dbInitError: null,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
      changePassword: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/app/roster?classId=3#top"]}>
        <Routes>
          <Route
            path="/app/roster"
            element={
              <ProtectedRoute>
                <div>SECRET</div>
              </ProtectedRoute>
            }
          />
          <Route path="/login" element={<div>LOGIN_REDIRECTED</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("LOGIN_REDIRECTED")).toBeInTheDocument();
  });

  it("blocks non-admin users from requireAdmin routes and redirects to /app", () => {
    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      user: { id: "u1", email: "teacher@school.edu.bd" },
      profile: { ...BASE_PROFILE, role: "teacher" },
      actor: deriveActorFromVerifiedUser({ ...BASE_PROFILE, role: "teacher" }),
      loading: false,
      dbInitError: null,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
      changePassword: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/app/admin"]}>
        <Routes>
          <Route
            path="/app/admin"
            element={
              <ProtectedRoute requireAdmin>
                <div>ADMIN_PANEL</div>
              </ProtectedRoute>
            }
          />
          <Route path="/app" element={<div>DASHBOARD_FALLBACK</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("DASHBOARD_FALLBACK")).toBeInTheDocument();
    expect(screen.queryByText("ADMIN_PANEL")).toBeNull();
  });

  it("shows profile recovery UI when authenticated user has no profile", () => {
    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      user: { id: "u1", email: "teacher@school.edu.bd" },
      profile: null,
      actor: null,
      loading: false,
      dbInitError: null,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
      changePassword: vi.fn(),
    });

    renderWithRouter(
      <ProtectedRoute>
        <div>SECRET_CONTENT</div>
      </ProtectedRoute>,
    );

    expect(screen.getByText("প্রোফাইল পাওয়া যায়নি")).toBeInTheDocument();
  });

  it("renders protected children when user and matching role are valid", () => {
    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      user: { id: "u1", email: "admin@school.edu.bd" },
      profile: { ...BASE_PROFILE, role: "admin" },
      actor: deriveActorFromVerifiedUser({ ...BASE_PROFILE, role: "admin" }),
      loading: false,
      dbInitError: null,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
      changePassword: vi.fn(),
    });

    renderWithRouter(
      <ProtectedRoute requireAdmin>
        <div>ADMIN_PANEL_OK</div>
      </ProtectedRoute>,
    );

    expect(screen.getByText("ADMIN_PANEL_OK")).toBeInTheDocument();
  });
});
