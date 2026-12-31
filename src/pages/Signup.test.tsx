import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Signup from "./Signup";
import { AuthProvider } from "../contexts/AuthContext";
import { db } from "../db/schema";
import { clearStoredSession, signUpLocal } from "../lib/localAuth";

describe("Signup first-run admin setup vs teacher signup", () => {
  beforeEach(async () => {
    localStorage.clear();
    clearStoredSession();
    await db.users.clear();
    await db.school.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows first-run admin setup when no admin exists", async () => {
    render(
      <MemoryRouter initialEntries={["/signup"]}>
        <AuthProvider>
          <Signup />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { name: "প্রথমবার অ্যাডমিন সেটআপ" }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/বিদ্যালয়ের নাম/), {
      target: { value: "আদর্শ সরকারি প্রাথমিক বিদ্যালয়" },
    });
    fireEvent.change(screen.getByLabelText(/অ্যাডমিনের নাম/), {
      target: { value: "মোঃ করিম" },
    });
    fireEvent.change(screen.getByLabelText(/ইমেইল/), {
      target: { value: "admin@ideal.edu.bd" },
    });
    fireEvent.change(screen.getByLabelText(/পাসওয়ার্ড/, { selector: "input" }), {
      target: { value: "secret123" },
    });

    fireEvent.click(screen.getByRole("button", { name: /অ্যাকাউন্ট তৈরি/ }));

    await waitFor(async () => {
      const admin = await db.users
        .where("email")
        .equals("admin@ideal.edu.bd")
        .first();
      expect(admin?.role).toBe("admin");
      expect(admin?.approved).toBe(true);
    });
  });

  it("registers subsequent signups as pending teachers and never overwrites school name", async () => {
    await signUpLocal(
      "admin@ideal.edu.bd",
      "secret123",
      "প্রধান শিক্ষক",
      "স্থায়ী স্কুল",
    );
    clearStoredSession();

    render(
      <MemoryRouter initialEntries={["/signup"]}>
        <AuthProvider>
          <Signup />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { name: "শিক্ষক অ্যাকাউন্ট তৈরি" }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/শিক্ষকের নাম/), {
      target: { value: "সহকারী শিক্ষক" },
    });
    fireEvent.change(screen.getByLabelText(/ইমেইল/), {
      target: { value: "teacher2@ideal.edu.bd" },
    });
    fireEvent.change(screen.getByLabelText(/পাসওয়ার্ড/, { selector: "input" }), {
      target: { value: "teacher123" },
    });

    fireEvent.click(screen.getByRole("button", { name: /অ্যাকাউন্ট তৈরি/ }));

    expect(
      await screen.findByText(/অ্যাডমিন অনুমোদনের পর লগইন করতে পারবেন/),
    ).toBeInTheDocument();

    const teacher = await db.users
      .where("email")
      .equals("teacher2@ideal.edu.bd")
      .first();
    expect(teacher?.role).toBe("teacher");
    expect(teacher?.approved).toBe(false);
    expect((await db.school.get("school"))?.name).toBe("স্থায়ী স্কুল");
  });
});
