import { useEffect, useState } from "react";
import { SunIcon, MoonIcon } from "./Icons";

const THEME_CHANGE_EVENT = "bejkhonda-theme-change";

function readInitialDark(): boolean {
  if (typeof document !== "undefined" && document.documentElement.classList.contains("dark")) {
    return true;
  }
  try {
    const saved = localStorage.getItem("theme");
    if (saved) return saved === "dark";
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

export function DarkModeToggle() {
  const [isDark, setIsDark] = useState(readInitialDark);

  useEffect(() => {
    const initial = readInitialDark();
    setIsDark(initial);
    document.documentElement.classList.toggle("dark", initial);

    const onSync = () => {
      setIsDark(document.documentElement.classList.contains("dark"));
    };
    window.addEventListener(THEME_CHANGE_EVENT, onSync);
    window.addEventListener("storage", onSync);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, onSync);
      window.removeEventListener("storage", onSync);
    };
  }, []);

  const toggle = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {
      // non-fatal
    }
    setIsDark(next);
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  };

  return (
    <button
      type="button"
      onClick={toggle}
      className="inline-flex items-center gap-2 px-3 py-2 rounded-full border text-sm font-medium transition-colors bg-white border-gray-200 text-gray-700 hover:bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-200 shadow-xs"
      aria-label="Toggle dark mode"
    >
      {isDark ? (
        <SunIcon size={16} className="text-amber-400" />
      ) : (
        <MoonIcon size={16} className="text-gray-600" />
      )}
      <span>{isDark ? "লাইট" : "ডার্ক"}</span>
    </button>
  );
}
