import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
} from "@testing-library/react";
import { DarkModeToggle } from "./DarkModeToggle";

describe("DarkModeToggle", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  it("toggles dark mode class and persists preference in localStorage", () => {
    render(<DarkModeToggle />);

    const btn = screen.getByRole("button", { name: "ডার্ক মোড পরিবর্তন করুন" });
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(btn).toHaveTextContent("ডার্ক");

    fireEvent.click(btn);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("theme")).toBe("dark");
    expect(btn).toHaveTextContent("লাইট");

    fireEvent.click(btn);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("theme")).toBe("light");
  });

  it("applies .dark class to documentElement when storage event arrives from another tab", () => {
    render(<DarkModeToggle />);

    expect(document.documentElement.classList.contains("dark")).toBe(false);

    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "theme",
          newValue: "dark",
          oldValue: "light",
        }),
      );
    });

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(
      screen.getByRole("button", { name: "ডার্ক মোড পরিবর্তন করুন" }),
    ).toHaveTextContent("লাইট");

    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "theme",
          newValue: "light",
          oldValue: "dark",
        }),
      );
    });

    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(
      screen.getByRole("button", { name: "ডার্ক মোড পরিবর্তন করুন" }),
    ).toHaveTextContent("ডার্ক");
  });
});
