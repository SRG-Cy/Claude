"use client";
import { useTheme } from "./useTheme";

export const THEME_KEY = "spendable_theme";

/** Switches between the dark and light look and remembers the choice in this browser. */
export default function ThemeToggle() {
  const theme = useTheme();
  const flip = () => {
    const next = theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch { /* private mode: the choice just lasts until the page closes */ }
  };
  return (
    <button type="button" onClick={flip} aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
      className="btn-ghost flex h-10 w-10 items-center justify-center rounded-full">
      {theme === "light" ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5" /></svg>
      )}
    </button>
  );
}
