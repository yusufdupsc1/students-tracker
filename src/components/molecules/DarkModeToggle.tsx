import { useEffect, useState } from "react";
import {
  isThemePreference,
  readValidatedStorage,
} from "../../lib/lightweightParsers";
import { reportError } from "../../lib/errorReporter";
import { ThemeToggleButton } from "../atoms/ThemeToggleButton";

const THEME_CHANGE_EVENT = "bejkhonda-theme-change";

function getInitialDark(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.classList.contains("dark")) return true;
  const saved = readValidatedStorage({
    storage: window.localStorage,
    key: "theme",
    validate: isThemePreference,
    parseAsJson: false,
    source: "DarkModeToggle.initialTheme",
    removeOnInvalid: true,
  });
  if (saved === "dark") return true;
  if (saved === "light") return false;
  return Boolean(
    window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
}

/**
 * Theme switcher molecule wrapping ThemeToggleButton atom and UI theme persistence.
 */
export function DarkModeToggle({
  variant = "default",
}: {
  readonly variant?: "default" | "hero";
} = {}) {
  const [dark, setDark] = useState<boolean>(getInitialDark);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) {
      root.classList.add("dark");
      root.setAttribute("data-theme", "dark");
    } else {
      root.classList.remove("dark");
      root.setAttribute("data-theme", "light");
    }
    try {
      window.localStorage.setItem("theme", dark ? "dark" : "light");
    } catch (err) {
      reportError(err, "DarkModeToggle.saveTheme");
    }
  }, [dark]);

  useEffect(() => {
    const onThemeSync = (e: Event) => {
      const next = (e as CustomEvent<{ dark: boolean }>).detail?.dark;
      if (typeof next === "boolean") setDark(next);
    };
    const onStorageSync = (e: StorageEvent) => {
      if (e.key !== "theme") return;
      if (e.newValue === "dark") setDark(true);
      else if (e.newValue === "light") setDark(false);
    };
    window.addEventListener(THEME_CHANGE_EVENT, onThemeSync);
    window.addEventListener("storage", onStorageSync);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeSync);
      window.removeEventListener("storage", onStorageSync);
    };
  }, []);

  const toggle = () => {
    setDark((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("theme", next ? "dark" : "light");
      } catch (err) {
        reportError(err, "DarkModeToggle.persistToggle");
      }
      window.dispatchEvent(
        new CustomEvent(THEME_CHANGE_EVENT, { detail: { dark: next } }),
      );
      return next;
    });
  };

  return <ThemeToggleButton dark={dark} onToggle={toggle} variant={variant} />;
}
