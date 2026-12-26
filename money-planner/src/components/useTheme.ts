"use client";
import { useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  const o = new MutationObserver(cb);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => o.disconnect();
};

/** The current theme, live. For the few places (chart series) that need a real colour value rather than a CSS variable. */
export const useTheme = () =>
  useSyncExternalStore<"dark" | "light">(subscribe, () => (document.documentElement.dataset.theme === "light" ? "light" : "dark"), () => "dark");
